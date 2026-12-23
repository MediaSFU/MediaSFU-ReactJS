import { EventType, ShowAlert } from "../../@types/types";

/**
 * Why the server is ending the room early, sent beside `timeRemaining` on `meetingTimeRemaining`.
 * - `"mediless-occupied"`: people are in the room but nobody has shared audio or video for 15 minutes. The server sends
 *   it to every member, in every event type (chat included), and ends the room when the time runs out unless someone
 *   turns on a microphone, camera or screen share.
 * Older servers send no reason, and the booked-duration countdown shows as before.
 */
export type MeetingTimeRemainingReason = "mediless-occupied" | (string & {});

export interface MeetingTimeRemainingOptions {
  timeRemaining: number;
  showAlert?: ShowAlert;
  eventType: EventType;
  reason?: MeetingTimeRemainingReason;
}

// Export the type definition for the function
export type MeetingTimeRemainingType = (options: MeetingTimeRemainingOptions) => Promise<void>;

/** A time in milliseconds as `m:ss`. */
export const formatMeetingTimeRemaining = (timeRemaining: number): string => {
  const ms = Math.max(0, Number(timeRemaining) || 0);
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
};

/** The sentence shown when the room ends because nobody shares audio or video. */
export const medialessWarningMessage = (timeRemaining: number): string =>
  `This room ends in ${formatMeetingTimeRemaining(timeRemaining)} unless someone shares audio or video.`;

/**
 * Shows the server's time-left warning.
 * - `reason: "mediless-occupied"`: "This room ends in 5:00 unless someone shares audio or video." in every event type,
 *   chat included.
 * - No reason: the booked-duration countdown, for non-chat event types.
 *
 * @param {MeetingTimeRemainingOptions} options - The options for the meeting time remaining.
 * @param {number} options.timeRemaining - The remaining time in milliseconds.
 * @param {Function} options.showAlert - The function to show an alert message.
 * @param {EventType} options.eventType - The type of the event.
 * @param {string} [options.reason] - Why the server is ending the room early (`"mediless-occupied"`), if it is.
 * @returns {Promise<void>} A promise that resolves when the operation is complete.
 *
 * @example
 * ```typescript
 * await meetingTimeRemaining({ timeRemaining: 450000, showAlert, eventType: "meeting" });
 * // "The event will end in 7:30 minutes."
 *
 * await meetingTimeRemaining({ timeRemaining: 300000, showAlert, eventType: "chat", reason: "mediless-occupied" });
 * // "This room ends in 5:00 unless someone shares audio or video."
 * ```
 */

export const meetingTimeRemaining = async ({
  timeRemaining,
  showAlert,
  eventType,
  reason,
}: MeetingTimeRemainingOptions): Promise<void> => {
  if (reason === "mediless-occupied") {
    showAlert?.({
      message: medialessWarningMessage(timeRemaining),
      type: "danger",
      duration: 10000,
    });
    return;
  }

  const timeRemainingString = formatMeetingTimeRemaining(timeRemaining);

  // Show alert with time remaining if eventType is not 'chat'
  if (eventType !== "chat") {
    showAlert?.({
      message: `The event will end in ${timeRemainingString} minutes.`,
      type: "success",
      duration: 3000,
    });
  }
};
