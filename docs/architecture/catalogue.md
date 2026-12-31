# Catalogue: categories, products and variants

A **product** is what a customer sees ("Cotton T-Shirt"). A **variant** is what is actually sold and stocked ("Blue / M"), with its own SKU and price. Every product has at least one variant.

These endpoints are for staff. The customer storefront gets its own endpoints in a later phase, so internal data cannot leak through a shared one.

## Access

| | Admin | Inventory Manager | Warehouse Staff | Customer |
|---|---|---|---|---|
| View | yes | yes | yes | no |
| See `averageCost` | yes | yes | no | no |
| Create, change, delete | yes | yes | no | no |

For warehouse staff `averageCost` is not even read from the database.

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /api/categories` | All categories with `productCount` |
| `POST /api/categories` | `{ name }` |
| `PATCH /api/categories/:id` | `{ name?, isActive? }` |
| `DELETE /api/categories/:id` | Only without products |
| `GET /api/products` | `search` (name or SKU), `categoryId`, `isActive`, `sort` (`newest`, `name`), `page`, `pageSize` (up to 100) |
| `GET /api/products/:id` | Product with images and variants |
| `POST /api/products` | `{ categoryId, name, description, variant: { sku, name, price, attributes? } }` |
| `PATCH /api/products/:id` | `{ categoryId?, name?, description?, isActive? }` |
| `DELETE /api/products/:id` | Only if no variant is in use |
| `PUT /api/products/:id/images` | `{ images: [url, ...] }`, replaces the whole list; the first is the main image |
| `POST /api/products/:id/variants` | `{ sku, name, price, attributes? }` |
| `PATCH /api/products/:id/variants/:variantId` | `{ name?, price?, attributes?, isActive? }` |
| `DELETE /api/products/:id/variants/:variantId` | Only if unused, and not the last one |

## Rules

- **SKU:** 3 to 40 characters from `A-Z`, `0-9` and `-`. Stored in uppercase, unique, and fixed after creation.
- **Price:** text such as `"499.00"`, greater than zero, at most two decimals. JavaScript numbers cannot hold every decimal exactly. Past orders keep their own price snapshot.
- **`averageCost`** cannot be set here. Goods receipts will change it.
- **Attributes:** at most five. Two variants of a product cannot have the same attributes; order and letter case do not matter.
- **Slug:** made from the name (`cotton-t-shirt`, then `cotton-t-shirt-2`). A rename does not change it, so links keep working.
- **Category names** are unique, ignoring letter case.
- **Images:** at most six `https` URLs. The server never opens them. If another website removes an image, it disappears here too.
- **Active:** an item can be sold only if its category, product and variant are all active. Deactivating a category does not change its products.

## Deleting

Deleting is only for mistakes that were never used. Everything else is deactivated, because old orders and stock history refer to it.

A variant is in use if it appears in stock, stock history, transfers, purchase orders, customer orders, customer carts or supplier lists. The API then answers `409` and names the places. The database would silently delete cart items and supplier links together with a variant, so the service checks them itself. It locks the variant first: putting a variant in a cart needs that lock too, so nothing can be added between the check and the delete.

| Code | Meaning |
|---|---|
| `CATEGORY_TAKEN`, `SKU_TAKEN`, `DUPLICATE_VARIANT` | Already exists |
| `CATEGORY_IN_USE`, `PRODUCT_IN_USE`, `VARIANT_IN_USE` | Deactivate it instead |
| `LAST_VARIANT` | A product needs at least one variant |
| `INVALID_CATEGORY` (400) | The category does not exist or is inactive |

## Consistency

- Every change and its audit entry are saved in one transaction: both or neither.
- An audit entry holds the user's id, the names of the changed fields, and values from a fixed list: category and product id, price, active status, and the number of images and attributes.
- Text that a user typed (names, SKUs, descriptions, attributes, image URLs, and slugs, which are made from names) is never logged, because it could contain a password or an access key. The log therefore shows that a description changed, but not its old text. `averageCost` is never logged either.
- Changes to one product lock its row and take turns, so two requests cannot both delete "the other" variant.
- If two people change the same field, the later change wins. The audit log shows who made each change.

## Known limitation: images are last write wins

`PUT /api/products/:id/images` replaces the whole list, and the admin page builds the new list from the one it loaded. If two people change the images of one product at the same time, the later save wins and the earlier change is lost without a warning:

1. Asha and Ravi both open a product with the images `[A]`.
2. Asha adds `B`. The list is now `[A, B]`.
3. Ravi, whose page still shows `[A]`, adds `C`. The list is now `[A, C]`, and `B` is gone.

The list is never half saved, because each save is one transaction. The audit log shows both changes with the number of images, but not the addresses, so a lost image has to be added again. Reloading the page before changing images makes this less likely.

V1 accepts this, because few people edit the same product at once. A later version could send the version of the product that the page loaded and answer `409` if it has changed since.
