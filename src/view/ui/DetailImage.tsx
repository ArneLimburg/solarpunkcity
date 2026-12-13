import type { FC } from "react";
import { getDetailImage } from "./detailImages";
import type { BuildingType } from "../../engine/gameDefinitions";

// Illustration below the panel header; nothing for types without an image.
export const DetailImage: FC<{ type: BuildingType; name: string }> = ({
  type,
  name,
}) => {
  const src = getDetailImage(type);
  if (src === undefined) return null;
  return (
    <img
      className="detail-image"
      data-testid="detail-image"
      src={src}
      alt={name}
      width={320}
      height={200}
    />
  );
};
