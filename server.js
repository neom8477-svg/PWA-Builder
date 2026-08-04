const express = require('express');
const multer = require('multer');
const Jimp = require('jimp');
const JSZip = require('jszip');
const cors = require('cors');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(__dirname));

const upload = multer({ storage: multer.memoryStorage() });
const ICON_SIZES = [16, 32, 72, 96, 128, 144, 152, 192, 384, 512];

// 1. Эндпоинт для генерации PWA (.zip)
app.post('/api/build-pwa', upload.single('icon'), async (req, res) => {
  try {
    const { appName, shortName, themeColor, bgColor } = req.body;
    const iconBuffer = req.file ? req.file.buffer : null;

    if (!iconBuffer) {
      return res.status(400).json({ error: 'Загрузите изображение иконки' });
    }

    const zip = new JSZip();
    const iconsFolder = zip.folder("icons");
    const manifestIcons = [];

    const image = await Jimp.read(iconBuffer);

    for (const size of ICON_SIZES) {
      const resizedImage = image.clone().resize(size, size);
      const resizedBuffer = await resizedImage.getBufferAsync(Jimp.MIME_PNG);
      const fileName = `icon-${size}x${size}.png`;
      
      iconsFolder.file(fileName, resizedBuffer);
      manifestIcons.push({
        src: `icons/${fileName}`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose: (size === 192 || size === 512) ? "any maskable" : "any"
      });
    }

    const manifest = {
      name: appName || "My PWA App",
      short_name: shortName || "PWA",
      start_url: "./index.html",
      display: "standalone",
      background_color: bgColor || "#ffffff",
      theme_color: themeColor || "#000000",
      icons: manifestIcons
    };
    zip.file("manifest.json", JSON.stringify(manifest, null, 2));

    const cleanShortName = (shortName || 'pwa').toLowerCase().replace(/\s+/g, '-');
    const swContent = `
const CACHE_NAME = '${cleanShortName}-v1';
const ASSETS = ['./', './index.html', './manifest.json', ${manifestIcons.map(i => `'./${i.src}'`).join(',\n  ')}];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))));
self.addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((res) => res || fetch(e.request))));`;
    zip.file("sw.js", swContent.trim());

    const indexContent = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="${themeColor}">
  <link rel="manifest" href="manifest.json">
  <title>${appName}</title>
</head>
<body>
  <h1>${appName}</h1>
  <p>Приложение успешно работает!</p>
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
    }
  <\/script>
</body>
</html>`;
    zip.file("index.html", indexContent);

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename=${cleanShortName}-pwa.zip`);
    res.send(zipBuffer);

  } catch (error) {
    console.error('Ошибка сборки PWA:', error);
    res.status(500).json({ error: 'Ошибка генерации ZIP' });
  }
});

// 2. Новый эндпоинт для генерации APK из ссылки
app.post('/api/build-apk', async (req, res) => {
  const { siteUrl, appName, packageId } = req.body;

  if (!siteUrl) {
    return res.status(400).json({ error: 'Укажите URL сайта (https://...)' });
  }

  const outputDir = path.join(__dirname, 'temp_apk_build');
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir);

  const cleanPackageId = packageId || 'com.example.pwaapp';
  const command = `pwabuilder-apk --manifest ${siteUrl}/manifest.json --packageName ${cleanPackageId} --out ${outputDir}`;

  console.log(`Запуск сборки APK: ${command}`);

  exec(command, (error, stdout, stderr) => {
    if (error) {
      console.error(`Ошибка при сборке APK: ${error.message}`);
      return res.status(500).json({ error: 'Не удалось собрать APK. Проверьте URL сайта.' });
    }

    // Ищем собранный apk файл в папке
    const files = fs.readdirSync(outputDir);
    const apkFile = files.find(file => file.endsWith('.apk'));

    if (!apkFile) {
      return res.status(500).json({ error: 'APK файл не был создан' });
    }

    const apkPath = path.join(outputDir, apkFile);
    res.download(apkPath, `${appName || 'app'}.apk`, () => {
      // Очищаем временные файлы после отправки
      fs.rmSync(outputDir, { recursive: true, force: true });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен! Перейди по адресу: http://localhost:${PORT}`);
});
