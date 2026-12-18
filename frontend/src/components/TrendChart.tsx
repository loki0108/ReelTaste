import type { DirectorFilm } from "../types.ts";

const WIDTH = 720;
const HEIGHT = 240;
const LEFT = 28;
const RIGHT = 12;
const TOP = 12;
const BOTTOM = 28;

const y = (rating: number) =>
  TOP + ((5 - rating) / 4) * (HEIGHT - TOP - BOTTOM);

export function TrendChart({ films }: { films: DirectorFilm[] }) {
  const step = (WIDTH - LEFT - RIGHT) / Math.max(films.length - 1, 1);
  const x = (index: number) => LEFT + index * step;

  const line = films
    .map((film, i) => film.trend && `${x(i)},${y(film.trend)}`)
    .filter(Boolean)
    .join(" ");

  return (
    <figure className="trend">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Average rating of each film, with a three-film average"
      >
        {[1, 2, 3, 4, 5].map((rating) => (
          <g key={rating}>
            <line
              className="grid-line"
              x1={LEFT}
              x2={WIDTH - RIGHT}
              y1={y(rating)}
              y2={y(rating)}
            />
            <text x={0} y={y(rating) + 4}>
              {rating}
            </text>
          </g>
        ))}

        <polyline className="trend-line" points={line} />

        {films.map(
          (film, i) =>
            film.averageRating && (
              <circle
                key={film.id}
                className="trend-dot"
                cx={x(i)}
                cy={y(film.averageRating)}
                r={5}
              >
                <title>
                  {`${film.title} (${film.releaseYear}): ${film.averageRating} from ${film.ratingCount} ratings`}
                </title>
              </circle>
            ),
        )}

        <text x={LEFT} y={HEIGHT - 6}>
          {films[0]?.releaseYear}
        </text>
        {films.length > 1 && (
          <text x={WIDTH - RIGHT} y={HEIGHT - 6} textAnchor="end">
            {films.at(-1)?.releaseYear}
          </text>
        )}
      </svg>
      <figcaption className="muted">
        Dots are single films. The line averages each film with the two before
        it.
      </figcaption>
    </figure>
  );
}