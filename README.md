# StockFlow

Multi-warehouse inventory management and e-commerce system. **Work in progress.**

**Stack:** React, Tailwind CSS, Redux Toolkit, Express, Prisma, PostgreSQL (Neon)

## Status

| Phase | Part | Status |
|---|---|---|
| 1 | Project setup | Done |
| 2 | Database schema, migrations and sample data | Done |
| 3 | Login, roles and account pages | Done |
| 4 | Categories, products, variants and image links: API and admin pages | Done |
| 5 | Warehouses, stock and staff management | Warehouse and user pages and the stock API are done; stock pages are planned |
| 6 | Suppliers, purchase orders and goods receipts | Planned |
| 7 | Customer storefront | Planned |
| 8 | Cart, checkout, payments and orders | Planned |
| 9 | Order fulfilment, stock transfers and returns | Planned |
| 10 | Dashboard and reports | Planned |
| 11 | Final testing and security review | Planned |
| 12 | Deployment | Planned |

The database already has tables for the planned phases (6 to 9), but there is no API or page for them yet.

## Local setup

Requires Node.js 24 LTS and a [Neon](https://neon.com) PostgreSQL database.

```bash
npm run install:all
cp server/.env.example server/.env   # then add your Neon connection strings
npm run jwt:secret --prefix server   # fills in JWT_SECRET
(cd server && npx prisma migrate deploy)
npm run db:seed --prefix server      # optional sample data
npm run admin:create --prefix server # first admin account
npm run dev
```

- App: http://localhost:5173
- API health: http://localhost:5001/api/health
- Database health: http://localhost:5001/api/health/db

Run the backend and frontend tests with `npm test`. Database tests need a local PostgreSQL: see [server/tests](server/tests/README.md). Database design and seed data: [docs/database](docs/database/README.md). Login, roles and deployment settings: [docs/architecture/authentication.md](docs/architecture/authentication.md). Products and categories: [docs/architecture/catalogue.md](docs/architecture/catalogue.md). Warehouses and stock: [docs/architecture/inventory.md](docs/architecture/inventory.md).
