import type { LetterGrade, QuantRating } from "@/lib/types";
import { gradeClass, ratingClass } from "@/lib/format";

export function RatingBadge({ rating }: { rating: QuantRating | null | undefined }) {
  return <span className={`rating-pill ${ratingClass(rating)}`}>{rating ?? "N/A"}</span>;
}

export function GradeBadge({ grade }: { grade: LetterGrade | null | undefined }) {
  return <span className={`grade-pill ${gradeClass(grade)}`}>{grade ?? "—"}</span>;
}
