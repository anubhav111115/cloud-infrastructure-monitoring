import { test, expect } from '@playwright/test';

const PASS = 'CloudOps!2026#E2E';
const SUPER_EMAIL = 'e2e.super@cloudops.local';
const VIEWER_EMAIL = 'e2e.viewer@cloudops.local';

test.describe('CloudOps Control Center E2E', () => {
  test.beforeAll(async ({ request }) => {
    // Initialize Super Admin if not already initialized
    const statusRes = await request.get('http://localhost:5000/api/v1/auth/setup-status');
    const { isInitialized } = await statusRes.json();
    if (!isInitialized) {
      await request.post('http://localhost:5000/api/v1/auth/setup', {
        data: { email: SUPER_EMAIL, password: PASS, full_name: 'E2E Super Admin' },
      });
    }

    // Login as Super Admin to ensure Viewer exists
    const loginRes = await request.post('http://localhost:5000/api/v1/auth/login', {
      data: { email: SUPER_EMAIL, password: PASS },
    });
    if (loginRes.ok()) {
      const { accessToken } = await loginRes.json();
      await request.post('http://localhost:5000/api/v1/users', {
        headers: { Authorization: `Bearer ${accessToken}` },
        data: { email: VIEWER_EMAIL, password: PASS, full_name: 'E2E Viewer', role: 'VIEWER' },
      });
    }
  });

  test('unauthenticated user is redirected from protected route to /login', async ({ page }) => {
    await page.goto('/servers');
    await expect(page).toHaveURL(/\/login/);
  });

  test('SUPER_ADMIN login, role-based navigation, monitoring views, and logout', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/login');
    await page.fill('#email', SUPER_EMAIL);
    await page.fill('#password', PASS);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL('http://localhost:5173/');
    await expect(page.getByText('Monitored Servers')).toBeVisible();
    await expect(page.getByText('10 / 11')).toBeVisible();

    // Super Admin sees admin navigation links
    await expect(page.getByRole('link', { name: 'Users' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Roles & Perms' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Audit Logs' })).toBeVisible();

    // Navigate to Services and verify Swap CRITICAL + Force Check
    await page.click('a[href="/services"]');
    await expect(page).toHaveURL(/\/services/);
    await expect(page.getByRole('cell', { name: 'Swap', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'CRITICAL', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Force Check' }).first()).toBeVisible();

    // Logout and verify protected route redirects to /login
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/incidents');
    await expect(page).toHaveURL(/\/login/);

    expect(errors).toEqual([]);
  });

  test('VIEWER login hides admin nav and blocks /admin/users with 403', async ({ page }) => {
    await page.goto('/login');
    await page.fill('#email', VIEWER_EMAIL);
    await page.fill('#password', PASS);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL('http://localhost:5173/');
    await expect(page.getByRole('link', { name: 'Servers' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Audit Logs' })).toHaveCount(0);

    // Direct navigation to admin route shows 403 Access Denied
    await page.goto('/admin/users');
    await expect(page.getByText(/Access Denied \(403\)/i)).toBeVisible();
  });
});
