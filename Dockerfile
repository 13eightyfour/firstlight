# Firstlight's universe server, run as a Cloud Run job on a schedule.
# Node 26 matches the JavaScript engine in current Chrome, so browsers replay
# the server's worlds exactly.
FROM node:26-slim
WORKDIR /app
COPY package.json ./
COPY js/sim ./js/sim
COPY js/config.js ./js/config.js
COPY server ./server
CMD ["node", "server/tick.js"]
