const fs = require("node:fs");
const path = require("node:path");
const sharp = require("../duel-arena/node_modules/sharp");
(async () => {
  const folder = path.resolve(process.argv[2]);
  fs.mkdirSync(path.join(folder, "assets"), { recursive: true });
  const logo = path.resolve("../duel-arena/public/avalon-icon.svg");
  await sharp(logo)
    .resize(128, 128)
    .png()
    .toFile(path.join(folder, "assets/avalon.png"));
  const sizes = [48, 256],
    images = [];
  for (const size of sizes)
    images.push(await sharp(logo).resize(size, size).png().toBuffer());
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((image, i) => {
    const at = 6 + 16 * i;
    header[at] = sizes[i] % 256;
    header[at + 1] = sizes[i] % 256;
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(image.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  fs.writeFileSync(
    path.join(folder, "avalon.ico"),
    Buffer.concat([header, ...images]),
  );
})();
