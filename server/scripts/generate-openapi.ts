import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  const app = await NestFactory.create(AppModule);
  // Same prefix as main.ts, so the paths match what the client calls
  app.setGlobalPrefix('api');

  const config = new DocumentBuilder()
    .setTitle('StepLadder Backend API')
    .setDescription('Backend for Lab and Homework Platform')
    .setVersion('1.0')
    .addCookieAuth(
      'access_token',
      { type: 'apiKey', in: 'cookie', name: 'access_token' },
      'access_token',
    )
    .addApiKey(
      { type: 'apiKey', name: 'X-API-Key', in: 'header' },
      'api-key',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  const outputPath = path.join(__dirname, '../openapi.json');
  fs.writeFileSync(outputPath, JSON.stringify(document, null, 2));

  console.log(`OpenAPI spec written to ${outputPath}`);

  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
