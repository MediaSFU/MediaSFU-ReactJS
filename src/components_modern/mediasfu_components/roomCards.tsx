import React, { useMemo } from 'react';
import { ModernAudioCard } from '../display_components/ModernAudioCard';
import type { ModernAudioCardOptions } from '../display_components/ModernAudioCard';
import { ModernMiniCard } from '../display_components/ModernMiniCard';
import { ModernVideoCard } from '../display_components/ModernVideoCard';
import { MediasfuColors } from '../core/theme/MediasfuColors';

/**
 * The cards of a room with `config`. The stage asks for red voice bars and, on a light page, hard black edges; here both
 * follow the room's colors. A room without `config` keeps the cards as they were.
 */
const useCardStyle = <S extends React.CSSProperties>(style: S | undefined, isDarkMode = true): S | undefined => {
  const border = style?.border;
  const edge = !isDarkMode && border === '2px solid black'
    ? `2px solid ${MediasfuColors.mixColors(MediasfuColors.background, '#000000', 0.12)}`
    : border;
  const text = JSON.stringify(style ?? null);
  // The same object while nothing changes, so a card draws again only when it has to.
  return useMemo(() => (style ? { ...style, border: edge } : style), [text, edge]);
};

export const RoomAudioCard: React.FC<ModernAudioCardOptions> = (props) => {
  const { isDarkMode, customStyle, showControls } = props;
  const style = useCardStyle(customStyle, isDarkMode);
  return (
    <ModernAudioCard
      {...props}
      customStyle={style}
      // The same shade as the frame, so that both can always be seen.
      barColor={MediasfuColors.roomAccent(isDarkMode !== false) ?? (isDarkMode === false ? MediasfuColors.primary : MediasfuColors.primaryDark)}
      nameShadow={isDarkMode !== false}
      speakingColor={MediasfuColors.roomAccent(isDarkMode !== false)}
      // In the grid the counter of people sits at the top right. The large card has it at the bottom left.
      infoPosition={showControls ? 'bottomLeft' : props.infoPosition}
    />
  );
};

export const RoomVideoCard: React.FC<React.ComponentProps<typeof ModernVideoCard>> = (props) => {
  const accent = MediasfuColors.roomAccent(props.isDarkMode !== false);
  return (
    <ModernVideoCard
      {...props}
      customStyle={useCardStyle(props.customStyle, props.isDarkMode)}
      speakingColor={accent}
      barColor={accent ?? props.barColor}
    />
  );
};

export const RoomMiniCard: React.FC<React.ComponentProps<typeof ModernMiniCard>> = (props) => (
  <ModernMiniCard {...props} customStyle={useCardStyle(props.customStyle, props.isDarkMode)} sheenInAvatar />
);
