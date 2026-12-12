FROM node:24-alpine
ENV HOST=0.0.0.0 PORT=8000 DATABASE_PATH=/data/echo.sqlite NODE_ENV=production
WORKDIR /app
COPY dist/ ./dist/
COPY server/*.js server/package.json ./server/
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8000
VOLUME ["/data"]
CMD ["node","server/main.js"]
