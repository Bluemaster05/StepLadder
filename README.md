# Senior Project

## Setup Instructions

### 1. Backend (Server)

1. Navigate to the server directory:

   ```bash
   cd server
   ```

2. Create a `.env` file from the example:

   ```bash
   cp .env.example .env
   ```

3. Fill in the `.env` file with your database credentials (PostgreSQL).

4. Start the database service with Docker:

   ```bash
   docker compose up -d
   ```

5. (Optional) Seed the database — choose **one** of the following:

   - **Fresh DB with seed data:**

     ```bash
     yarn db:seed:fresh
     ```

   - **Fresh DB without seed data:**

     ```bash
     yarn db:schema:fresh
     ```

6. Start the development server:

   ```bash
   yarn start:dev
   ```

### 2. Frontend (Client)

Open a **separate** terminal and navigate to the client directory:

```bash
cd client
```

Then start the Next.js development server:

```bash
yarn next dev
```

---

The app should now be running on `http://localhost:3000`.
