/**
 * DailyFiber brand mark: botanical leaf fused with a luminous fiber-optic light arc.
 */
export function DailyFiberMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="df-leaf-grad" x1="6" y1="6" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="65%" stopColor="#d8fff0" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#9bf2d8" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id="df-fiber-arc" x1="8" y1="28" x2="29" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0a73a8" />
          <stop offset="55%" stopColor="#00a7d6" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      {/* Crisp botanical leaf silhouette */}
      <path
        d="M28.5 7.5C19.2 7.5 11.4 12.1 8.8 20.6C7.7 24.1 8.2 27.1 8.6 28.4C9.9 28.8 12.9 29.3 16.4 28.2C24.9 25.6 28.5 17.8 28.5 7.5Z"
        fill="url(#df-leaf-grad)"
      />
      {/* Luminous fiber-optic central vein & pulse arc */}
      <path
        d="M9.5 27.5C13.8 22.6 19.6 16.4 26.8 9.8"
        stroke="url(#df-fiber-arc)"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <path
        d="M15.2 21.8C16.5 19.2 19.5 17.4 22.5 17.2"
        stroke="#0c8bc2"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
      {/* Specular fiber-optic light nodes */}
      <circle cx="26.5" cy="10" r="2.1" fill="#ffffff" />
      <circle cx="17.8" cy="18.6" r="1.4" fill="#ffffff" fillOpacity="0.9" />
    </svg>
  );
}

/**
 * Lightweight decorative Frutiger Aero backdrop featuring sunlit sky glow,
 * rolling translucent meadow-glass hills, fiber-optic light arcs, and water-droplet bokeh.
 */
export function AeroBackdrop() {
  return (
    <div className="aero-backdrop" aria-hidden="true">
      <div className="aero-backdrop__sun-glow" />
      <div className="aero-backdrop__aqua-mist" />
      <svg
        className="aero-backdrop__svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Horizon Meadow Gradients */}
          <linearGradient id="aero-hill-back" x1="0" y1="610" x2="1440" y2="900" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#94e3f6" stopOpacity="0.46" />
            <stop offset="50%" stopColor="#9becc8" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#7adfa9" stopOpacity="0.44" />
          </linearGradient>

          <linearGradient id="aero-hill-front" x1="200" y1="680" x2="1320" y2="900" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#b2f0d4" stopOpacity="0.56" />
            <stop offset="55%" stopColor="#8ce2c7" stopOpacity="0.44" />
            <stop offset="100%" stopColor="#72d2e8" stopOpacity="0.42" />
          </linearGradient>

          {/* Fiber-Optic Glass Ribbons */}
          <linearGradient id="aero-fiber-ribbon-1" x1="60" y1="240" x2="1380" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="28%" stopColor="#ffffff" stopOpacity="0.65" />
            <stop offset="64%" stopColor="#7de3ff" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="aero-fiber-ribbon-2" x1="180" y1="430" x2="1420" y2="180" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="35%" stopColor="#a7f3d0" stopOpacity="0.45" />
            <stop offset="72%" stopColor="#ffffff" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          {/* Water Droplet Bokeh Gradients */}
          <radialGradient id="aero-droplet-glass" cx="32%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
            <stop offset="42%" stopColor="#d8f7ff" stopOpacity="0.42" />
            <stop offset="82%" stopColor="#7fdcf7" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.68" />
          </radialGradient>

          <radialGradient id="aero-droplet-mint" cx="30%" cy="28%" r="74%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="48%" stopColor="#d5fce8" stopOpacity="0.38" />
            <stop offset="84%" stopColor="#7be8b9" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.62" />
          </radialGradient>

          {/* Leaf Silhouette Accent */}
          <linearGradient id="aero-leaf-accent" x1="1210" y1="670" x2="1410" y2="880" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#35c488" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0f96c7" stopOpacity="0.1" />
          </linearGradient>
        </defs>

        {/* Diagonal Fiber-Optic Light Arcs */}
        <path
          d="M-60 320 C 310 170, 790 250, 1500 55"
          stroke="url(#aero-fiber-ribbon-1)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M-40 352 C 330 205, 820 278, 1510 88"
          stroke="url(#aero-fiber-ribbon-1)"
          strokeWidth="1.2"
          strokeOpacity="0.65"
        />
        <path
          d="M40 480 C 440 320, 920 390, 1490 190"
          stroke="url(#aero-fiber-ribbon-2)"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Crisp Fiber Light Sparkle Nodes */}
        <g opacity="0.72">
          <circle cx="386" cy="224" r="3.5" fill="#ffffff" />
          <circle cx="386" cy="224" r="9" fill="#7be3ff" fillOpacity="0.32" />
          <circle cx="1014" cy="176" r="4" fill="#ffffff" />
          <circle cx="1014" cy="176" r="11" fill="#89f0c8" fillOpacity="0.34" />
          <circle cx="1238" cy="264" r="3" fill="#ffffff" />
          <circle cx="1238" cy="264" r="8" fill="#7be3ff" fillOpacity="0.3" />
        </g>

        {/* Floating Translucent Water-Droplet Bokeh */}
        <g className="aero-droplet">
          <circle cx="152" cy="188" r="38" fill="url(#aero-droplet-glass)" stroke="#ffffff" strokeOpacity="0.55" />
          <ellipse cx="139" cy="172" rx="11" ry="6" transform="rotate(-24 139 172)" fill="#ffffff" fillOpacity="0.75" />
        </g>

        <g className="aero-droplet aero-droplet--slow">
          <circle cx="1285" cy="154" r="52" fill="url(#aero-droplet-glass)" stroke="#ffffff" strokeOpacity="0.52" />
          <ellipse cx="1266" cy="133" rx="15" ry="8" transform="rotate(-24 1266 133)" fill="#ffffff" fillOpacity="0.72" />
        </g>

        <g className="aero-droplet aero-droplet--alt">
          <circle cx="1165" cy="236" r="22" fill="url(#aero-droplet-mint)" stroke="#ffffff" strokeOpacity="0.55" />
          <ellipse cx="1158" cy="228" rx="6" ry="3.5" transform="rotate(-20 1158 228)" fill="#ffffff" fillOpacity="0.78" />
        </g>

        <g className="aero-droplet aero-droplet--slow">
          <circle cx="242" cy="272" r="17" fill="url(#aero-droplet-mint)" stroke="#ffffff" strokeOpacity="0.5" />
          <ellipse cx="236" cy="266" rx="5" ry="2.8" transform="rotate(-20 236 266)" fill="#ffffff" fillOpacity="0.8" />
        </g>

        {/* Rolling Translucent Horizon Hills */}
        <path
          d="M0 735 C 240 640, 560 648, 860 726 C 1110 792, 1300 742, 1440 692 L 1440 900 L 0 900 Z"
          fill="url(#aero-hill-back)"
        />
        <path
          d="M0 735 C 240 640, 560 648, 860 726 C 1110 792, 1300 742, 1440 692"
          stroke="#ffffff"
          strokeOpacity="0.65"
          strokeWidth="2"
        />

        <path
          d="M0 806 C 310 744, 620 790, 960 742 C 1185 710, 1330 734, 1440 762 L 1440 900 L 0 900 Z"
          fill="url(#aero-hill-front)"
        />
        <path
          d="M0 806 C 310 744, 620 790, 960 742 C 1185 710, 1330 734, 1440 762"
          stroke="#ffffff"
          strokeOpacity="0.72"
          strokeWidth="1.6"
        />

        {/* Subtle Botanical Leaf Silhouette Accent (Lower Right) */}
        <path
          d="M1410 688 C 1320 698, 1254 748, 1236 832 C 1296 842, 1378 796, 1410 688 Z"
          fill="url(#aero-leaf-accent)"
        />
        <path
          d="M1245 824 C 1294 780, 1344 742, 1398 702"
          stroke="#ffffff"
          strokeOpacity="0.45"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
