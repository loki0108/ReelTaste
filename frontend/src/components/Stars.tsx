export function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>
      <span className="stars-filled" style={{ width: `${rating * 20}%` }}>
        ★★★★★
      </span>
      ★★★★★
    </span>
  );
}

type InputProps = { value: number; onChange: (value: number) => void };

// An invisible slider on top of the stars, so mouse and keyboard both work
export function StarInput({ value, onChange }: InputProps) {
  return (
    <div className="star-input">
      <div className="star-slider">
        <Stars rating={value} />
        <input
          type="range"
          min="0"
          max="5"
          step="0.5"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label="Rating"
          aria-valuetext={value ? `${value} out of 5` : "No rating"}
        />
      </div>
      <span className="muted">{value ? `${value} / 5` : "No rating"}</span>
    </div>
  );
}