import { Routes } from '@angular/router';
import { ShopLayout } from './layout/shop-layout/shop-layout';
import { customerGuard } from './customer-guard';

// The shop: browsing is open to everyone; the cart and checkout need a signed-in account.
export const shopRoutes: Routes = [
    { path: '', redirectTo: 'home', pathMatch: 'full' },
    {
        path: '', component: ShopLayout, children: [
            { path: 'home', loadComponent: () => import('./pages/home/home').then((c) => c.Home), title: 'Shop' },
            // All products: search, category, offers, price, order (in the address)
            { path: 'products', loadComponent: () => import('./pages/products/products').then((c) => c.Products), title: 'Products' },
            { path: 'productdetails/:id', loadComponent: () => import('./pages/productdetails/productdetails').then((c) => c.Productdetails), title: 'Product' },
            { path: 'login', loadComponent: () => import('./pages/login/login').then((c) => c.Login), title: 'Sign in' },
            { path: 'register', loadComponent: () => import('./pages/register/register').then((c) => c.Register), title: 'Register' },
            { path: 'forgot-password', loadComponent: () => import('./pages/forgotpassword/forgotpassword').then((c) => c.Forgotpassword), title: 'Forgot password' },
            { path: 'reset-password', loadComponent: () => import('./pages/resetpassword/resetpassword').then((c) => c.Resetpassword), title: 'Reset password' },
            { path: 'cart', canActivate: [customerGuard], loadComponent: () => import('./pages/cart/cart').then((c) => c.Cart), title: 'Shopping Cart' },
            { path: 'checkout', canActivate: [customerGuard], loadComponent: () => import('./pages/checkout/checkout').then((c) => c.Checkout), title: 'Checkout' },
            { path: 'terms', loadComponent: () => import('@shared/components/terms-of-service/terms-of-service').then((c) => c.TermsOfService), title: 'شروط الاستخدام' },
            { path: 'privacy', loadComponent: () => import('@shared/components/privacy-policy/privacy-policy').then((c) => c.PrivacyPolicy), title: 'سياسة الخصوصية' },
            { path: 'account', canActivate: [customerGuard], loadComponent: () => import('./pages/account/account').then((c) => c.Account), title: 'My account' },
        ]
    },
    { path: '**', redirectTo: 'home' }
];
