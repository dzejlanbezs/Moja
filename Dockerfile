FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data
WORKDIR /app
COPY package.json server.js admin-password.txt ./
COPY assets ./assets
COPY config ./config
COPY leaderboard ./leaderboard
COPY rewards ./rewards
COPY index.html ./
COPY data ./data
RUN mkdir -p /data && chown -R node:node /data /app
USER node
VOLUME ["/data"]
EXPOSE 8080
CMD ["node", "server.js"]
