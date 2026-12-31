# Static benchmark v1

Only the predeclared projections are scored. See docs/phase-iv-c.md for denominators and limits.

## Base edges

| Measure | TP | FP | FN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| JAVA_TYPE | 11 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| CALL | 1 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| OpenFeign | 1 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| RestTemplate | 0 | 0 | 1 | undefined | 0.0000 | 0.0000 |
| WebClient | 1 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| Gateway | 1 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| SERVICE_ROUTE | 1 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |

## Mixed base-side impacts

| Measure | TP | FP | FN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| all | 13 | 0 | 1 | 1.0000 | 0.9286 | 0.9630 |
| direct | 9 | 0 | 1 | 1.0000 | 0.9000 | 0.9474 |
| indirect | 4 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| directBaseline | 9 | 0 | 5 | 1.0000 | 0.6429 | 0.7826 |
| reachabilityBaseline | 13 | 0 | 1 | 1.0000 | 0.9286 | 0.9630 |
| literalMismatch | 2 | 0 | 2 | 1.0000 | 0.5000 | 0.6667 |

## Logic target tests

| Measure | TP | FP | FN | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|
| discovery | 10 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| recommendations | 6 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| direct | 3 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |
| indirect | 3 | 0 | 0 | 1.0000 | 1.0000 | 1.0000 |

## Author-defined review preferences

- mixed agreed on 30/37 ordered pairs with 7 missing. Top 3 overlap was 2/3.
- logic agreed on 14/14 ordered pairs with 0 missing. Top 4 overlap was 4/4.
- withdraw agreed on 6/11 ordered pairs with 3 missing. Top 3 overlap was 2/3.

## Retrieval

- At 1 positions, 1 of six relevant tests versus 1 by identity.
- At 3 positions, 3 of six relevant tests versus 2 by identity.
- At 5 positions, 5 of six relevant tests versus 4 by identity.

## Median elapsed milliseconds

| Stage | Graph rebuild | Graph reuse |
|---|---:|---:|
| changeTotal | 2.499 | 2.316 |
| compareThroughRisk | 2212.088 | 583.580 |
| decodeAndRisk | 6.651 | 5.317 |
| diff | 522.276 | 578.692 |
| discovery | 8.757 | 0.000 |
| extract | 1230.506 | 0.000 |
| graphResidual | 381.461 | 0.001 |
| link | 1.714 | 0.000 |
| parse | 80.033 | 0.000 |
| propagation | 0.653 | 0.587 |
| risk | 1.505 | 1.248 |
| testSelection | 2.623 | 2.238 |
| throughSelection | 2214.117 | 585.775 |

Separate saved HTTP median 194.424 ms and p95 218.720 ms.

Static associations cannot establish runtime coverage, regressions or calibrated probabilities.
