import type { CardScale } from "@kanbranch/api-client";
import { FlagIcon, GaugeIcon, type LucideIcon } from "lucide-react";

/** The icon that stands for each scale wherever a level shows. */
export const SCALE_ICONS: Readonly<Record<CardScale, LucideIcon>> = {
  priority: FlagIcon,
  complexity: GaugeIcon,
};
