# Development image: runs the Vite dev server with hot reload.
# Production serving (static build behind a web server) is part of Stage 6.
FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev"]
