# StockFlow

Multi-warehouse inventory management and e-commerce system. **Work in progress:** only the project foundation exists so far.

**Stack:** React, Tailwind CSS, Redux Toolkit, Express, Prisma, PostgreSQL (Neon)

## Local setup

Requires Node.js 24 LTS and a [Neon](https://neon.com) PostgreSQL database.

```bash
npm run install:all
cp server/.env.example server/.env   # then add your Neon connection strings
npm run dev
```

- App: http://localhost:5173
- API health: http://localhost:5001/api/health
- Database health: http://localhost:5001/api/health/db

Run the backend tests with `npm test`.
