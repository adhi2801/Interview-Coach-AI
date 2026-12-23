// frontend/src/pages/landing/ScrambleLabel.jsx
//
// The section label with its text scrambled in on scroll. Kept apart from
// ./blueprint so GSAP loads with the below-the-fold chunk, not the hero.

import React from "react";
import { ScrambleText } from "../../components/fx/Effects";
import { Label as StaticLabel } from "./blueprint";

export function Label(props) {
  return <StaticLabel {...props} Text={ScrambleText} />;
}
