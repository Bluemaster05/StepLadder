import type {
  FeedbackType,
  UserFeedbackDto,
  UserFeedbackListResponseDto,
} from "@/lib/api/user-feedback.api";
import { formatUserName } from "@/lib/userName";

export type { FeedbackType };

/** The longest message the server takes */
export const MAX_FEEDBACK_LENGTH = 5000;

/** Every kind of feedback, in the order the form and the admin tabs show them */
export const FEEDBACK_TYPES: { type: FeedbackType; label: string; tabLabel: string }[] = [
  { type: "BUG_REPORT", label: "Bug report", tabLabel: "Bug reports" },
  { type: "FEATURE_REQUEST", label: "Feature request", tabLabel: "Feature requests" },
  { type: "SUGGESTION", label: "Suggestion", tabLabel: "Suggestions" },
  { type: "OTHER", label: "Other", tabLabel: "Other" },
];

export function feedbackTypeLabel(type: FeedbackType): string {
  return FEEDBACK_TYPES.find((t) => t.type === type)?.label ?? type;
}

/** The Send feedback form (see useSendFeedbackForm) */
export interface SendFeedbackFormState {
  /** Null until they pick one */
  type: FeedbackType | null;
  setType: (type: FeedbackType) => void;
  message: string;
  setMessage: (value: string) => void;
  canSubmit: boolean;
  submitting: boolean;
  errorMessage: string | null;
  /** The last one was sent; the form is hidden until they choose to send another */
  sent: boolean;
  onSubmit: () => void;
  onSendAnother: () => void;
}

/** One piece of feedback, as the admin page shows it */
export interface FeedbackItem {
  id: number;
  type: FeedbackType;
  message: string;
  /** Null once their account is deleted */
  author: { name: string; email: string } | null;
  createdAt: string;
}

export function toFeedbackItem(feedback: UserFeedbackDto): FeedbackItem {
  const { id, type, message, user, createdAt } = feedback;
  return {
    id,
    type,
    message,
    author: user ? { name: formatUserName(user), email: user.email } : null,
    createdAt,
  };
}

export type FeedbackTypeFilter = "all" | FeedbackType;

/** All feedback there is, in total and per type (from the server, not just the loaded page) */
export type FeedbackCounts = UserFeedbackListResponseDto["counts"];

/** e.g. "Dec 23, 2026, 4:05 PM" */
export function formatSentAt(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
