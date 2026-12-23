import { protectToasts } from '../../shared/frontend-security';
import { prepareRecoveryLink } from '../../shared/recovery-link';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';


declare const iziToast: Parameters<typeof protectToasts>[0];
prepareRecoveryLink(window);
protectToasts(iziToast);

platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(err => console.error(err));
