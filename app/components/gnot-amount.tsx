import { formatGnot } from "../lib/amounts";
import "./gnot-amount.css";

export default function GnotAmount({ value }: { value: string | null }) {
  return (
    <span className="gnot-amount" data-empty={value === null}>
      {value === null ? (
        <svg
          className="gnot-amount-placeholder"
          viewBox="0 0 24 2"
          role="img"
          aria-label="Unavailable"
        >
          <path d="M0 1h24" stroke="currentColor" strokeWidth="2" />
        </svg>
      ) : (
        <span className="gnot-amount-value">{formatGnot(value)}</span>
      )}
      <small>GNOT</small>
    </span>
  );
}
