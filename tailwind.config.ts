import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "var(--color-primary)",
        "primary-active": "var(--color-primary-active)",
        "primary-disabled": "var(--color-primary-disabled)",
        "on-primary": "var(--color-on-primary)",
        "primary-container": "var(--color-primary-container)",
        "on-primary-container": "var(--color-on-primary-container)",
        accent: "var(--color-accent)",
        "on-accent": "var(--color-on-accent)",
        "accent-container": "var(--color-accent-container)",
        "on-accent-container": "var(--color-on-accent-container)",
        background: "var(--color-background)",
        "on-background": "var(--color-on-background)",
        surface: "var(--color-surface)",
        "on-surface": "var(--color-on-surface)",
        "on-surface-variant": "var(--color-on-surface-variant)",
        "surface-container-low": "var(--color-surface-container-low)",
        "surface-container": "var(--color-surface-container)",
        "surface-container-high": "var(--color-surface-container-high)",
        outline: "var(--color-outline)",
        "outline-variant": "var(--color-outline-variant)",
        "hairline-soft": "var(--color-hairline-soft)",
        body: "var(--color-body)",
        "muted-soft": "var(--color-muted-soft)",
        success: "var(--color-success)",
        "on-success": "var(--color-on-success)",
        "success-container": "var(--color-success-container)",
        "on-success-container": "var(--color-on-success-container)",
        danger: "var(--color-danger)",
        "danger-hover": "var(--color-danger-hover)",
        "on-danger": "var(--color-on-danger)",
        "danger-container": "var(--color-danger-container)",
        "on-danger-container": "var(--color-on-danger-container)",
        text: "var(--color-text)",
        "text-secondary": "var(--color-text-secondary)",
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          "Inter",
          '"Gayathri"',
          "Roboto",
          "system-ui",
          "sans-serif",
        ],
      },
      fontSize: {
        "display-lg": [
          "28px",
          { lineHeight: "34px", letterSpacing: "-0.44px", fontWeight: "700" },
        ],
        "headline-lg": [
          "22px",
          { lineHeight: "26px", letterSpacing: "-0.44px", fontWeight: "600" },
        ],
        "headline-md": [
          "20px",
          { lineHeight: "24px", letterSpacing: "-0.18px", fontWeight: "600" },
        ],
        "title-lg": [
          "18px",
          { lineHeight: "22px", letterSpacing: "0px", fontWeight: "600" },
        ],
        "title-md": [
          "16px",
          { lineHeight: "20px", letterSpacing: "0px", fontWeight: "600" },
        ],
        "body-lg": [
          "16px",
          { lineHeight: "24px", letterSpacing: "0px", fontWeight: "400" },
        ],
        "body-md": [
          "14px",
          { lineHeight: "20px", letterSpacing: "0px", fontWeight: "400" },
        ],
        "label-lg": [
          "14px",
          { lineHeight: "18px", letterSpacing: "0px", fontWeight: "500" },
        ],
        "label-md": [
          "12px",
          { lineHeight: "16px", letterSpacing: "0.1px", fontWeight: "600" },
        ],
        "label-sm": [
          "12px",
          { lineHeight: "14px", letterSpacing: "0.2px", fontWeight: "500" },
        ],
      },
      spacing: {
        xs: "var(--space-xs)",
        sm: "var(--space-sm)",
        md: "var(--space-md)",
        lg: "var(--space-lg)",
        xl: "var(--space-xl)",
        "2xl": "var(--space-2xl)",
        "touch-min": "var(--touch-min)",
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        DEFAULT: "var(--radius-default)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        card: "var(--radius-card)",
        button: "var(--radius-button)",
        chip: "var(--radius-chip)",
        full: "var(--radius-full)",
      },
      boxShadow: {
        "card-float": "var(--shadow-card-float)",
        modal: "var(--shadow-modal)",
        upward: "var(--shadow-upward)",
      },
      transitionDuration: {
        "state-change": "var(--motion-state-duration)",
        "surface-enter": "var(--motion-enter-duration)",
        "surface-exit": "var(--motion-exit-duration)",
      },
      transitionTimingFunction: {
        "state-change": "var(--motion-state-easing)",
        "surface-enter": "var(--motion-enter-easing)",
        "surface-exit": "var(--motion-exit-easing)",
      },
    },
  },
  plugins: [],
};

export default config;
