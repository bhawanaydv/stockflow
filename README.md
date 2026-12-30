# StockFlow

Multi-warehouse inventory management and e-commerce system. **Work in progress:** only the project foundation exists so far.

**Stack:** React, Tailwind CSS, Redux Toolkit, Express, Prisma, PostgreSQL (Neon)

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

Run the backend and frontend tests with `npm test`. Database tests need a local PostgreSQL: see [server/tests](server/tests/README.md). Database design and seed data: [docs/database](docs/database/README.md). Login, roles and deployment settings: [docs/architecture/authentication.md](docs/architecture/authentication.md).
