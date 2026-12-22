import { protectToasts } from '../../shared/frontend-security';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';


declare const iziToast: Parameters<typeof protectToasts>[0];
protectToasts(iziToast);

platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(err => console.error(err));
