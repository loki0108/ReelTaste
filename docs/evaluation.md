# Evaluation

How the recommendations were measured and tuned. The [README](../README.md#results) has the summary.

| Method | Precision@10 | Recall@10 | Coverage | Users |
|---|---|---|---|---|
| Popularity | 0.1247 | 0.0951 | 0.7% | 603 |
| Collaborative filtering | 0.1852 | 0.1754 | 3.3% | 603 |
| Embeddings | 0.0041 | 0.0032 | 6.1% | 603 |
| Hybrid | 0.1866 | 0.1770 | 3.3% | 603 |

**Method.** For every MovieLens user with at least 5 films rated 4 stars or more, 20% of those films are hidden. Each method sees only the remaining ratings and recommends 10 films the user hasn't rated there. The split is fixed, so every run gives the same numbers, and app accounts are left out.

- **Precision@10:** the share of the 10 films that were hidden favourites. A user with 5 liked films has only one hidden, so their best possible score is 0.1.
- **Recall@10:** the share of a user's hidden favourites that were found.
- **Coverage:** the share of all 9,742 films recommended to at least one user.
- **Popularity:** the films with the most ratings of 4 stars or more.
- **Embeddings:** the films closest to the average vector of the user's liked films, where 5-star films count twice as much as 4-star ones.
- **Hybrid:** merges the top 100 of collaborative filtering and of embeddings by position (reciprocal rank fusion).

**Tuning.** Two settings were tuned on a separate validation split taken from the training data, never the test films above. The first is how strongly the similarity formula penalises popular films.

| Popularity penalty | Precision@10 | Recall@10 | Coverage | Users |
|---|---|---|---|---|
| 0.5 (plain cosine) | 0.1229 | 0.1543 | 1.7% | 599 |
| 0.6 | 0.1244 | 0.1579 | 2.1% | 599 |
| 0.7 | 0.1250 | 0.1628 | 2.6% | 599 |
| **0.8 (used)** | 0.1247 | 0.1593 | 3.1% | 599 |

The rule was to take the strongest penalty with precision within 5% of the best. Scores here can't be compared with the test table, because the split is different.

The second is how much the embeddings count in the hybrid. The weight with the best precision was used.

| Embedding weight | Precision@10 | Recall@10 | Coverage | Users |
|---|---|---|---|---|
| **0.1 (used)** | 0.1252 | 0.1597 | 3.2% | 599 |
| 0.25 | 0.1247 | 0.1594 | 3.3% | 599 |
| 0.5 | 0.0745 | 0.0987 | 6.5% | 599 |
| 0.75 | 0.0083 | 0.0146 | 7.1% | 599 |

To reproduce these tables, set up [local development](../README.md#development) and run these in `backend/`. Each takes a few minutes:

```sh
npm run evaluate
npm run evaluate -- --tune
```
