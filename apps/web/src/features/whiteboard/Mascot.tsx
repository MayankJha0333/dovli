import { useId } from "react";
import { cn } from "@dovli/ui";

/** idle: waiting. think: working out what to say. talk: saying it. draw: drawing on the board. cheer: lesson done. */
export type Mood = "idle" | "think" | "talk" | "draw" | "cheer";

// Dovi, the whiteboard tutor: a little bird folded from paper, in the colours of Dovli's mark
// (blue to violet to pink). Drawn here as one SVG; how it moves for each mood is in tutor.css,
// and it keeps still for people who ask for less motion.
export function Mascot({ mood = "idle", size = 72, className }: { mood?: Mood; size?: number; className?: string }) {
  const p = `dv${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <span className={cn("tutor-mascot inline-block", className)} data-mood={mood} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 80 80" width={size} height={size}>
        <defs>
          <linearGradient id={`${p}b`} x1="14" y1="18" x2="62" y2="70" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#7DB4FF" />
            <stop offset=".5" stopColor="#A592FF" />
            <stop offset="1" stopColor="#E39AEC" />
          </linearGradient>
          <linearGradient id={`${p}w`} x1="26" y1="40" x2="50" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#E4EBFF" />
            <stop offset="1" stopColor="#F6C9F0" />
          </linearGradient>
          <linearGradient id={`${p}t`} x1="4" y1="46" x2="20" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#8E9BFF" />
            <stop offset="1" stopColor="#C58BF2" />
          </linearGradient>
        </defs>
        <ellipse className="tutor-shadow" cx="38" cy="74" rx="18" ry="2.6" fill="#000" opacity=".12" />
        <g className="tutor-body">
          {/* feet */}
          <path d="M32 66v5M44 66v5M29.5 71.5h5M41.5 71.5h5" fill="none" stroke="#F5A54A" strokeWidth="2.4" strokeLinecap="round" />
          {/* tail: two paper folds */}
          <path d="M17 46 4 44l8 12z" fill={`url(#${p}t)`} />
          <path d="M17 46 6 55l11 3z" fill="#B79CFA" />
          {/* body */}
          <path d="M14 42c0-15 11-26 26-26 14 0 24 10 24 23 0 15-11 27-27 27-13 0-23-9-23-24z" fill={`url(#${p}b)`} />
          {/* a fold of light across the chest, like a crease in paper */}
          <path d="M40 16c14 0 24 10 24 23 0 9-4 17-10.5 22C58 50 55 31 40 16z" fill="#fff" opacity=".16" />
          {/* crest */}
          <path d="M37 17.5 39.5 8l5 8.5z" fill="#8FA8FF" />
          <path d="M42 17 47.5 10.5 48.5 18z" fill="#B79CFA" />
          {/* wing */}
          <g className="tutor-wing">
            <path d="M24 40c8-3 18-1 25 4-2 10-10 17-21 17-3-6-5-13-4-21z" fill={`url(#${p}w)`} />
            <path d="M25 41c7 3 13 8 16 15" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="1.4" strokeLinecap="round" />
          </g>
          {/* cheek */}
          <circle cx="55.5" cy="41" r="3.6" fill="#FF9EC4" opacity=".55" />
          {/* eye */}
          <g className="tutor-eye">
            <circle cx="50" cy="32" r="5.6" fill="#fff" />
            <circle className="tutor-pupil" cx="51.2" cy="32.3" r="2.9" fill="#2B2350" />
            <circle cx="52.3" cy="31" r="1" fill="#fff" />
          </g>
          {/* beak: the lower half opens when it talks */}
          <path className="tutor-beak-low" d="M62 38.5h8l-8 4z" fill="#F08A3C" />
          <path d="M62 33.5 72.5 38.5H62z" fill="#FFB85C" />
        </g>
      </svg>
    </span>
  );
}
