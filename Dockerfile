FROM node:18-bullseye

# Установка Java (JDK) и необходимых утилит
RUN apt-get update && apt-get install -y \
    openjdk-11-jdk \
    wget \
    unzip \
    && rm -rf /var/lib/apt-get/lists/*

# Установка официального CLI PWABuilder глобально
RUN npm install -g @pwabuilder/cli

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3000
CMD ["npm", "start"]
