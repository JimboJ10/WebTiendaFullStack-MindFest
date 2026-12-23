import { currentProfile } from '../../../auth.interceptor';
import { Component, OnInit } from '@angular/core';

@Component({
  standalone: false,
  selector: 'app-siderbar',
  templateUrl: './siderbar.component.html',
  styleUrl: './siderbar.component.css'
})
export class SiderbarComponent implements OnInit {
  accountOpen = false;

  nombres: string | null = null;
  email: string | null = null;

  constructor() {}

  ngOnInit(): void {
    this.nombres = currentProfile()?.nombres ?? null;
    this.email = currentProfile()?.email ?? null;

  }

}
