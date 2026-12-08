"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle, X } from "lucide-react";
import { loginSchema, registerSchema, usernameSchema } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AuthRequestError, checkUsernameAvailability } from "./api";

type AuthDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isRegistering: boolean;
  setIsRegistering: (registering: boolean) => void;
  onSignIn: (username: string, password: string) => Promise<void>;
  onCloseAutoFocus: (event: Event) => void;
};

type AuthField = "username" | "password" | "confirmPassword";
type FieldErrors = Partial<Record<AuthField, string>>;
const usernameTaken = "Esse nome de usuário já está em uso. Escolha outro.";

function validateUsername(username: string) {
  if (!username) return "Digite seu nome de usuário.";
  const result = usernameSchema.safeParse(username);
  if (result.success) return;
  const issue = result.error.issues[0];
  if (issue.code === "invalid_format" && /\p{M}/u.test(username.normalize("NFD"))) {
    return "Use letras sem acento. Por exemplo, troque “ã” por “a”.";
  }
  return issue.message;
}

function validatePassword(password: string, isRegistering: boolean) {
  if (!password) return "Digite sua senha.";
  const result = (isRegistering ? registerSchema : loginSchema).shape.password.safeParse(password);
  if (!result.success) return isRegistering ? result.error.issues[0].message : "Use no máximo 512 caracteres na senha.";
}

function validateConfirmation(password: string, confirmation: string) {
  if (password === confirmation) return;
  return confirmation ? "Digite a mesma senha do campo acima." : "Digite sua senha novamente.";
}

export function AuthDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  isRegistering,
  setIsRegistering,
  onSignIn,
}: AuthDialogProps) {
  const [pending, setPending] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} onCloseAutoFocus={onCloseAutoFocus} className={isRegistering ? "" : "inset-shadow-[0_0_1rem_0] inset-shadow-brand/50"}>
        <DialogTitle className="text-center text-2xl p-4 max-w-70 mx-auto">
          {isRegistering ? "Entre na comunidade e divirta-se!" : "Bem-vinde de volta. Entre para continuar."}
        </DialogTitle>
        <AuthForm
          key={isRegistering ? "register" : "login"}
          isRegistering={isRegistering}
          onSignIn={onSignIn}
          pending={pending}
          setPending={setPending}
        />
        <div className="mt-8 flex items-center justify-center gap-2 text-center text-sm">
          {isRegistering ? "Já tem uma conta?" : "Novo por aqui?"}
          <Button
            disabled={pending}
            variant="secondary"
            onClick={() => setIsRegistering(!isRegistering)}
          >
            {isRegistering ? "Entrar" : "Cadastre-se"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AuthForm({
  isRegistering,
  onSignIn,
  pending,
  setPending,
}: Pick<AuthDialogProps, "isRegistering" | "onSignIn"> & {
  pending: boolean;
  setPending: (pending: boolean) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const focusControl = useRef<AuthField | "submitButton" | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState<AuthField | null>(null);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [hasPasswordInput, setHasPasswordInput] = useState(false);
  const [availability, setAvailability] = useState<{ username: string; status: "available" | "taken" | "unknown" } | null>(null);
  const parsedUsername = usernameSchema.safeParse(usernameDraft);
  const usernameToCheck = isRegistering && parsedUsername.success ? parsedUsername.data.toLowerCase() : null;
  const checkedStatus = availability?.username === usernameToCheck ? availability?.status : undefined;
  const usernameError = fieldErrors.username ?? (checkedStatus === "taken" ? usernameTaken : undefined);
  const usernameAvailable = checkedStatus === "available" && !usernameError;
  const usernameUnavailable = isRegistering && usernameError === usernameTaken;

  useEffect(() => {
    if (!usernameToCheck) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const available = await checkUsernameAvailability(usernameToCheck, controller.signal);
        if (!controller.signal.aborted) setAvailability({ username: usernameToCheck, status: available ? "available" : "taken" });
      } catch {
        if (!controller.signal.aborted) setAvailability({ username: usernameToCheck, status: "unknown" });
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [usernameToCheck]);

  useEffect(() => {
    if (pending || !focusControl.current) return;
    const control = formRef.current?.elements.namedItem(focusControl.current);
    if (control instanceof HTMLElement) control.focus();
    focusControl.current = null;
  }, [fieldErrors, pending]);

  function updateField(event: FormEvent<HTMLInputElement>, name: AuthField) {
    const { value, form } = event.currentTarget;
    const errors: FieldErrors = {};
    if (name === "username") {
      if (value.trim().toLowerCase() !== usernameDraft.trim().toLowerCase()) setAvailability(null);
      setUsernameDraft(value);
      errors.username = validateUsername(value.trim());
    } else {
      const data = new FormData(form ?? undefined);
      const password = String(data.get("password") ?? "");
      const confirmation = String(data.get("confirmPassword") ?? "");
      if (name === "password") {
        setHasPasswordInput(Boolean(value));
        errors.password = validatePassword(value, isRegistering);
      }
      if (isRegistering && (confirmation || name === "confirmPassword")) {
        errors.confirmPassword = validateConfirmation(password, confirmation);
      }
    }
    setFieldErrors(current => ({ ...current, ...errors }));
    setFormError("");
  }

  const usernameHint = editing === "username" && usernameDraft ? (
    !isRegistering ? "Use o nome de usuário escolhido no cadastro."
      : checkedStatus === "unknown" ? "Não foi possível verificar agora. Você ainda pode criar a conta."
      : "De 3 a 24 caracteres. Use letras sem acento, números, ponto ou sublinhado (_)."
  ) : undefined;
  const usernameFeedback = usernameError ?? (usernameAvailable ? "Nome de usuário disponível." : usernameHint);
  const passwordFeedback = fieldErrors.password ?? (isRegistering && editing === "password" && hasPasswordInput
    ? "Use de 8 a 128 caracteres." : undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const data = new FormData(event.currentTarget);
    const username = String(data.get("username") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const confirmation = String(data.get("confirmPassword") ?? "");
    const errors: FieldErrors = {
      username: validateUsername(username) ?? (availability?.username === username.toLowerCase() && availability.status === "taken" ? usernameTaken : undefined),
      password: validatePassword(password, isRegistering),
      confirmPassword: isRegistering ? validateConfirmation(password, confirmation) : undefined,
    };

    focusControl.current = errors.username ? "username"
      : errors.password ? "password"
      : errors.confirmPassword ? "confirmPassword" : null;
    setFieldErrors(errors);
    setFormError("");
    if (focusControl.current) return;

    setPending(true);
    try {
      await onSignIn(username, password);
    } catch (error) {
      focusControl.current = "submitButton";
      if (error instanceof AuthRequestError && isRegistering && error.code === "USERNAME_TAKEN") {
        focusControl.current = "username";
        setFieldErrors({ username: usernameTaken });
      } else if (error instanceof AuthRequestError && error.code === "INVALID_CREDENTIALS") {
        setFormError("Usuário ou senha incorretos. Confira se você digitou seu nome de usuário e tente novamente.");
      } else if (error instanceof AuthRequestError && (error.code === "RATE_LIMIT" || error.status === 429)) {
        setFormError("Muitas tentativas. Aguarde um pouco antes de tentar novamente.");
      } else {
        setFormError("Não foi possível conectar à Croebet. Tente novamente.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} className="mt-4 max-w-72 mx-auto grid gap-4" noValidate onSubmit={submit}>
      <div className="grid gap-2">
        <Field htmlFor="auth-username">Nome de usuário</Field>
        <div className="relative">
          <Input
            id="auth-username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            disabled={pending}
            required
            className={(usernameAvailable || usernameUnavailable) ? "pr-10" : undefined}
            aria-invalid={Boolean(usernameError) || undefined}
            aria-describedby={usernameFeedback ? "auth-username-feedback" : undefined}
            onFocus={() => setEditing("username")}
            onBlur={() => setEditing(null)}
            onInput={event => updateField(event, "username")}
          />
          {usernameAvailable && (
            <CheckCircle data-slot="username-available" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-tertiary" aria-hidden="true" />
          )}
          {usernameUnavailable && (
            <X data-slot="username-unavailable" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-destructive" aria-hidden="true" />
          )}
        </div>
        <p id="auth-username-feedback" aria-live="polite" className={cn(
          usernameError ? "text-sm text-destructive" : "text-xs text-muted",
          (!usernameFeedback || (usernameAvailable && editing !== "username")) && "sr-only",
        )}>
          {usernameFeedback}
        </p>
      </div>
      <div className="grid gap-2">
        <Field htmlFor="auth-password">Senha</Field>
        <PasswordInput
          id="auth-password"
          name="password"
          autoComplete={isRegistering ? "new-password" : "current-password"}
          disabled={pending}
          required
          aria-invalid={Boolean(fieldErrors.password) || undefined}
          aria-describedby={passwordFeedback ? "auth-password-feedback" : undefined}
          onFocus={() => setEditing("password")}
          onBlur={() => setEditing(null)}
          onInput={event => updateField(event, "password")}
        />
        {passwordFeedback && (
          <p id="auth-password-feedback" className={fieldErrors.password ? "text-sm text-destructive" : "text-xs text-muted"}>
            {passwordFeedback}
          </p>
        )}
      </div>
      {isRegistering && (
        <div className="grid gap-2">
          <Field htmlFor="auth-password-confirmation">Confirmar senha</Field>
          <PasswordInput
            id="auth-password-confirmation"
            name="confirmPassword"
            autoComplete="new-password"
            disabled={pending}
            required
            aria-invalid={Boolean(fieldErrors.confirmPassword) || undefined}
            aria-describedby={fieldErrors.confirmPassword ? "auth-confirmation-feedback" : undefined}
            onInput={event => updateField(event, "confirmPassword")}
          />
          {fieldErrors.confirmPassword && (
            <p id="auth-confirmation-feedback" className="text-sm text-destructive">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>
      )}
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <Button className={isRegistering ? "bg-tertiary" : ""} type="submit" name="submitButton" loading={pending}>
        {isRegistering ? "Criar conta" : "Entrar"}
      </Button>
    </form>
  );
}
