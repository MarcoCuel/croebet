
"use client";

import { memo, useMemo, type ReactNode } from "react";
import { Color, Vector2 } from "three";
import type { ThreeElements } from "@react-three/fiber";

export const CRYSTAL_BALL_RADIUS = 0.93;
export const CRYSTAL_CORE_RADIUS = 0.865;
export const CRYSTAL_BALL_CENTER_Y = 0.28;

const vertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewPosition;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vPosition = position;

    vec4 mvPosition =
      modelViewMatrix * vec4(position, 1.0);

    vViewPosition = -mvPosition.xyz;

    gl_Position =
      projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uLightColor;
  uniform vec3 uGlassColor;

  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewPosition;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPosition);
    vec3 P = normalize(vPosition);

    float facing = max(dot(N, V), 0.0);

    // Blue gradient, brighter at the bottom.
    float gradient = smoothstep(
      -0.85,
      0.85,
      -N.y + N.x * 0.15
    );

    vec3 color = mix(
      uColor,
      uLightColor,
      gradient * 0.8
    );

    // Subtle internal variations.
    float cloud = sin(
      P.x * 3.5 +
      P.y * 4.0 +
      sin(P.z * 4.0) * 1.4
    );

    cloud = cloud * 0.5 + 0.5;
    cloud = smoothstep(0.3, 0.9, cloud);

    color = mix(
      color,
      uLightColor,
      cloud * 0.13
    );

    // Soft luminous glass rim.
    float fresnel = pow(1.0 - facing, 2.8);

    color = mix(
      color,
      uGlassColor,
      fresnel * 0.75
    );

    // Large, soft studio reflection.
    vec3 lightDirection = normalize(
      vec3(-0.45, 0.55, 0.8)
    );

    vec3 halfDirection = normalize(
      lightDirection + V
    );

    float reflection = max(
      dot(N, halfDirection),
      0.0
    );

    float softHighlight = pow(reflection, 9.0);
    float sharpHighlight = pow(reflection, 48.0);

    color = mix(
      color,
      uGlassColor,
      softHighlight * 0.42
    );

    color += vec3(1.0) *
      sharpHighlight * 0.28;

    // Secondary lower reflection.
    vec3 lowerLight = normalize(
      vec3(0.35, -0.85, 0.45)
    );

    float lowerGlow = pow(
      max(dot(N, lowerLight), 0.0),
      3.0
    );

    color += uLightColor *
      lowerGlow * 0.16;

    gl_FragColor = vec4(color, 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

type CrystalBallModelProps = Omit<
  ThreeElements["group"],
  "children"
> & {
  color?: string;
  baseColor?: string;
  glassColor?: string;
  children?: ReactNode;
};

export const CrystalBallModel = memo(
  function CrystalBallModel({
    color = "#0878E8",
    baseColor = "#292631",
    glassColor = "#D5F8FF",
    children,
    ...props
  }: CrystalBallModelProps) {
    const baseProfile = useMemo(
      () => [
        new Vector2(0, -0.99),
        new Vector2(0.72, -0.99),
        new Vector2(0.76, -0.985),
        new Vector2(0.78, -0.97),
        new Vector2(0.785, -0.95),

        // Smooth curved pedestal.
        new Vector2(0.78, -0.91),
        new Vector2(0.765, -0.86),
        new Vector2(0.74, -0.80),
        new Vector2(0.71, -0.74),
        new Vector2(0.67, -0.68),
        new Vector2(0.62, -0.62),
        new Vector2(0.57, -0.56),
        new Vector2(0.53, -0.51),
        new Vector2(0.49, -0.48),

        new Vector2(0, -0.48),
      ],
      [],
    );

    const uniforms = useMemo(
      () => ({
        uColor: {
          value: new Color(color),
        },
        uLightColor: {
          value: new Color("#72E5FF"),
        },
        uGlassColor: {
          value: new Color(glassColor),
        },
      }),
      [color, glassColor],
    );

    return (
      <group {...props}>
        {/* Simple curved pedestal */}
        <mesh>
          <latheGeometry
            args={[baseProfile, 96]}
          />

          <meshStandardMaterial
            color={baseColor}
            roughness={0.48}
            metalness={0.15}
          />
        </mesh>

        {/* Crystal sphere */}
        <group
          position={[
            0,
            CRYSTAL_BALL_CENTER_Y,
            0,
          ]}
        >
          {children ?? (
            <mesh>
              <sphereGeometry
                args={[
                  CRYSTAL_BALL_RADIUS,
                  64,
                  64,
                ]}
              />

              <shaderMaterial
                uniforms={uniforms}
                vertexShader={vertexShader}
                fragmentShader={fragmentShader}
                toneMapped={false}
              />
            </mesh>
          )}

          {/* Optional shell for future internal effects */}
          {children != null && (
            <mesh renderOrder={10}>
              <sphereGeometry
                args={[
                  CRYSTAL_BALL_RADIUS,
                  64,
                  64,
                ]}
              />

              <meshPhysicalMaterial
                color={glassColor}
                roughness={0.12}
                metalness={0}
                transparent
                opacity={0.16}
                depthWrite={false}
                clearcoat={1}
                clearcoatRoughness={0.08}
              />
            </mesh>
          )}
        </group>
      </group>
    );
  },
);
