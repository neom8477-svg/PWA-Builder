FROM node:18-bullseye

# Установка Java (JDK) и инструментов Android
RUN apt-get update && apt-get install -y \
    openjdk-11-jdk \
    wget \
    unzip \
    && rm -rf /var/lib/apt-get/lists/*

# Установка pwabuilder-apk глобально
RUN npm install -g pwabuilder-apk

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3000
CMD ["npm", "start"]
