import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pngjs from 'pngjs';

const { PNG } = pngjs;
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, '..');
const imageDirectory = path.join(projectRoot, 'assets', 'images');
const masterPath = path.join(imageDirectory, 'ballie-icon-master.png');
const brandBackground = [242, 237, 255, 255];

function readPng(filePath) {
  return PNG.sync.read(fs.readFileSync(filePath));
}

function writePng(fileName, png) {
  fs.writeFileSync(path.join(imageDirectory, fileName), PNG.sync.write(png));
}

function createCanvas(width, height, color = [0, 0, 0, 0]) {
  const png = new PNG({ width, height });
  for (let offset = 0; offset < png.data.length; offset += 4) {
    png.data[offset] = color[0];
    png.data[offset + 1] = color[1];
    png.data[offset + 2] = color[2];
    png.data[offset + 3] = color[3];
  }
  return png;
}

function alphaBounds(png) {
  let left = png.width;
  let top = png.height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.data[(y * png.width + x) * 4 + 3] <= 4) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  if (right < left || bottom < top) throw new Error('The Ballie master has no visible pixels.');
  return { left, top, right, bottom, width: right - left + 1, height: bottom - top + 1 };
}

function samplePremultiplied(png, x, y) {
  const x0 = Math.max(0, Math.min(png.width - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(png.height - 1, Math.floor(y)));
  const x1 = Math.min(png.width - 1, x0 + 1);
  const y1 = Math.min(png.height - 1, y0 + 1);
  const dx = x - x0;
  const dy = y - y0;
  const points = [
    [x0, y0, (1 - dx) * (1 - dy)],
    [x1, y0, dx * (1 - dy)],
    [x0, y1, (1 - dx) * dy],
    [x1, y1, dx * dy],
  ];
  let alpha = 0;
  const color = [0, 0, 0];

  for (const [pointX, pointY, weight] of points) {
    const offset = (pointY * png.width + pointX) * 4;
    const pointAlpha = png.data[offset + 3] / 255;
    alpha += pointAlpha * weight;
    for (let channel = 0; channel < 3; channel += 1) {
      color[channel] += png.data[offset + channel] * pointAlpha * weight;
    }
  }

  if (alpha <= 0) return [0, 0, 0, 0];
  return [
    Math.round(color[0] / alpha),
    Math.round(color[1] / alpha),
    Math.round(color[2] / alpha),
    Math.round(alpha * 255),
  ];
}

function renderCentered(master, size, maximumWidth, maximumHeight = maximumWidth) {
  const bounds = alphaBounds(master);
  const scale = Math.min(maximumWidth / bounds.width, maximumHeight / bounds.height);
  const renderedWidth = Math.max(1, Math.round(bounds.width * scale));
  const renderedHeight = Math.max(1, Math.round(bounds.height * scale));
  const left = Math.round((size - renderedWidth) / 2);
  const top = Math.round((size - renderedHeight) / 2);
  const canvas = createCanvas(size, size);

  for (let y = 0; y < renderedHeight; y += 1) {
    const sourceY = bounds.top + ((y + 0.5) / renderedHeight) * bounds.height - 0.5;
    for (let x = 0; x < renderedWidth; x += 1) {
      const sourceX = bounds.left + ((x + 0.5) / renderedWidth) * bounds.width - 0.5;
      const color = samplePremultiplied(master, sourceX, sourceY);
      const offset = ((top + y) * size + left + x) * 4;
      canvas.data[offset] = color[0];
      canvas.data[offset + 1] = color[1];
      canvas.data[offset + 2] = color[2];
      canvas.data[offset + 3] = color[3];
    }
  }

  return canvas;
}

function composite(background, foreground) {
  const result = createCanvas(background.width, background.height);
  for (let offset = 0; offset < result.data.length; offset += 4) {
    const foregroundAlpha = foreground.data[offset + 3] / 255;
    const backgroundAlpha = background.data[offset + 3] / 255;
    const outputAlpha = foregroundAlpha + backgroundAlpha * (1 - foregroundAlpha);

    for (let channel = 0; channel < 3; channel += 1) {
      const foregroundValue = foreground.data[offset + channel];
      const backgroundValue = background.data[offset + channel];
      result.data[offset + channel] = outputAlpha === 0
        ? 0
        : Math.round(
            (foregroundValue * foregroundAlpha
              + backgroundValue * backgroundAlpha * (1 - foregroundAlpha))
              / outputAlpha,
          );
    }
    result.data[offset + 3] = Math.round(outputAlpha * 255);
  }
  return result;
}

function monochrome(foreground) {
  const result = createCanvas(foreground.width, foreground.height);
  for (let offset = 0; offset < result.data.length; offset += 4) {
    result.data[offset] = 0;
    result.data[offset + 1] = 0;
    result.data[offset + 2] = 0;
    result.data[offset + 3] = foreground.data[offset + 3];
  }
  return result;
}

function glowCanvas(size) {
  const canvas = createCanvas(size, size);
  const center = (size - 1) / 2;
  const radius = size * 0.46;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const distance = Math.hypot(x - center, y - center) / radius;
      if (distance >= 1) continue;
      const strength = Math.pow(1 - distance, 2) * 0.52;
      const offset = (y * size + x) * 4;
      canvas.data[offset] = 109;
      canvas.data[offset + 1] = 59;
      canvas.data[offset + 2] = 245;
      canvas.data[offset + 3] = Math.round(strength * 255);
    }
  }
  return canvas;
}

const master = readPng(masterPath);
const adaptiveForeground = renderCentered(master, 1024, 620, 620);
const adaptiveBackground = createCanvas(1024, 1024, brandBackground);
const splashLogo = renderCentered(master, 1024, 840, 840);
const compactLogo = renderCentered(master, 512, 430, 430);
const glowingLogo = renderCentered(master, 1024, 610, 610);

writePng('android-icon-foreground.png', adaptiveForeground);
writePng('android-icon-background.png', adaptiveBackground);
writePng('android-icon-monochrome.png', monochrome(adaptiveForeground));
writePng('icon.png', composite(adaptiveBackground, adaptiveForeground));
writePng('splash-icon.png', splashLogo);
writePng('expo-logo.png', compactLogo);
writePng('logo-glow.png', composite(glowCanvas(1024), glowingLogo));

console.log('Generated Ballie adaptive icon, app icon, splash, Expo-logo, and glow assets.');
