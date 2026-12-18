type Props = { path: string | null; title: string };

export function Poster({ path, title }: Props) {
  if (!path) return <div className="poster poster-missing">{title}</div>;
  return (
    <img
      className="poster"
      src={`https://image.tmdb.org/t/p/w342${path}`}
      alt={`Poster of ${title}`}
      loading="lazy"
    />
  );
}