import { cn } from "@/lib/utils";

// Drawn inline because the two joke cards move. The other illustrations are files in public/games/sextou.
const lift = "motion-safe:animate-sextou-lift";

function Hand() {
  return <>
    <path fill="#1c1220" d="M203 1090h114v500H203z"/>
    <path fill="#c98a5e" d="M208 1034V1002q-2-17-18-40-10-17-14-37-6-17-26-28-12-11-2-19 20-10 40 6 24 32 48 41 49-9 76-21l66-32q16-10 24 0 23-10 38-5 10 7 4 15 16 2 14 14-4 8-14 14 4 12-6 22l-98 68q-26 14-28 34z"/>
    <path fill="#a9673f" d="M280 1018h36l-4 16h-30z"/>
    <g fill="none" stroke="#a9673f" strokeWidth="6" strokeLinecap="round">
    <path d="M398 876 326 914M442 884 346 930M442 911 365 948M308 911q30 12 57 37M258 976q14-28 66-25M232 926q26 10 30 32"/>
    </g>
    <path fill="#fff8ec" d="M195 1028h130v64H195z"/>
    <g fill="none" stroke="#8f86a8" strokeWidth="7" strokeLinecap="round">
    <path d="M113 950q3 30 19 47M135 928q3 47 32 73M473 936q-18 39-65 56M483 966q-13 30-47 41"/>
    </g>
  </>;
}

/** 67: the hands weigh one thing against the other. */
export function SixSeven() {
  return <>
    <path fill="#8f86a8" d="M0 540h400v60H0z"/>
    <g transform="scale(.533) translate(-64 -70)">
    <g className={lift}>
    <Hand />
    </g>
    <g transform="translate(880 -217) scale(-1 1)">
    <g className={cn(lift, "[animation-delay:-1.2s]")}>
    <Hand />
    </g>
    </g>
    <g transform="translate(262 792) scale(1 1)">
    <path d="M0-52V52M-40 14 0 52 40 14" fill="none" stroke="#fff8ec" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
    <g transform="translate(618 572) scale(1 -1)">
    <path d="M0-52V52M-40 14 0 52 40 14" fill="none" stroke="#fff8ec" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
    </g>
  </>;
}

/** 69: fork and spoon chase each other. */
export function SixNine() {
  return <>
    <path fill="#8f86a8" d="M0 540h400v60H0z"/>
    <g className="origin-center [transform-box:fill-box] motion-safe:animate-sextou-swing">
    <g transform="translate(0 62) scale(.463)">
    <g stroke="#5f6b80" strokeWidth="9" strokeLinejoin="round" fill="#c3c9d2">
    <path d="M306 397q10-8 15 3l-85 124q-2 14 11 12l86-121q10-7 14 4l-81 126q-1 13 12 11l82-123q10-6 14 4l-77 129q0 13 12 10l78-126q10-7 14 5l-79 145q-17 40-60 42-30 8-47 48-19 50-15 100 12 110 100 175 50 25 72 43 20 32 0 58-27 20-66 0Q166 960 160 790q-2-90 35-162 4-18-7-43-6-35 17-65z"/>
    <path d="M485 440q-5-48 40-50 35 2 85 60 98 120 97 260-5 80-39 140 0 20 9 45 7 65-37 125-50 56-120 54-52-8-50-84 8-100 90-140 30-8 52-12 28-12 43-68 17-50 10-120-20-110-115-160-58-12-65-50z"/>
    </g>
    <path fill="#98a3b3" d="M304 618q-20 20-46 18-34 8-49 52-20 50-15 102 12 112 102 180 50 26 70 44 6 10 2 22-24-30-82-58-98-76-110-188-4-60 18-110 16-44 50-56 36 4 60-6z"/>
    <path fill="#98a3b3" d="M490 454q14 24 64 34 98 50 116 162 6 70-10 120-14 52-38 66 18 2 34-28 24-50 24-130-4-110-76-184-50-50-114-40z"/>
    <path d="M214 530q-20 28-12 56M200 640q-28 70-26 150M640 500q50 90 52 190" stroke="#f3f6fa" strokeWidth="9" fill="none" strokeLinecap="round"/>
    <path fill="#f3f6fa" d="M206 560q24 34 84 44-26 20-58 14-30-20-26-58zM508 408q40-10 76 30-44-20-76-30z"/>
    <path fill="#7e8b9e" d="M560 868q90-28 108 32 4 60-38 112-50 54-115 52-37-14-33-79 10-80 78-117z"/>
    <path fill="#aab4c2" d="M580 888q66-18 78 24 2 54-34 96-44 46-96 46-28-12-24-62 12-70 76-104z"/>
    <path fill="#dfe4ea" d="M604 918q40-6 42 22-4 44-36 74-38 30-72 28-16-12-8-44 18-56 74-80z"/>
    <path d="M548 1036q50-10 78-56" stroke="#fff" strokeWidth="13" fill="none" strokeLinecap="round"/>
    <ellipse cx="637" cy="954" rx="6" ry="11" transform="rotate(25 637 954)" fill="#fff"/>
    <g fill="#fff8ec">
    <path d="M129 712q-42 142 54 263-64-130-54-263zM239 768q16 166 188 180-132-28-188-180zM438 520q162-4 187 182-20-142-187-182zM680 483q108 126 56 272 10-146-56-272z"/>
    <path d="m543 584 5 11 11 5-11 5-5 11-5-11-11-5 11-5zM322 857l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" transform="translate(0 0)"/>
    <circle cx="657" cy="456" r="7"/>
    <circle cx="462" cy="558" r="5"/>
    <circle cx="570" cy="631" r="5"/>
    <circle cx="297" cy="841" r="5"/>
    <circle cx="405" cy="913" r="5"/>
    <circle cx="198" cy="1000" r="7"/>
    </g>
    </g>
    </g>
  </>;
}
