import { bootstrapApplication } from '@angular/platform-browser';
import { shopConfig } from './app/app.config';
import { ShopApp } from './app/app';

bootstrapApplication(ShopApp, shopConfig)
  .catch((err) => console.error(err));
