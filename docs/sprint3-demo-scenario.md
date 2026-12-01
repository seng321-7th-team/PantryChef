# S3-11 — MVP Demo Scenario

**Status:** Draft. The stock values below are expected results to be verified in the running application.

**Related issue:** [S3-11 — #150](https://github.com/seng321-7th-team/PantryChef/issues/150)

## Setup

Use Tomato Soup as the demo menu item. Its recipe requires 300 g of tomatoes per portion. As a manager, record 1,000 g of opening stock using `POST /inventory/adjustments` with the reason `INITIAL_STOCK`.

## Demo steps and expected results

| Step | Order status | Physical stock | Reserved stock | Available stock |
| --- | --- | ---: | ---: | ---: |
| Confirm the opening stock. | — | 1,000 g | 0 g | 1,000 g |
| As a waiter, order one portion of Tomato Soup. | `Pending` | 1,000 g | 300 g | 700 g |
| As a chef, start preparing the order. | `Preparing` | 700 g | 0 g | 700 g |
| As a chef, mark the order as ready. | `Ready` | 700 g | 0 g | 700 g |

Creating the order reserves 300 g. Starting preparation deducts those 300 g from physical stock and clears the reservation. Marking the order as ready leaves the stock values unchanged.
