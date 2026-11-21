// Production builds (ng build / ng build shop) use this file instead of environment.ts (angular.json
// fileReplacements), so it cannot import from environment.ts: the shape is repeated here.
// On the server each app calls the API on its own address: Nginx passes /backend/... to the API
// (deploy/README.md), so no domain is built in and the same build works on any domain.
export interface Environment {
    production: boolean;
    baseUrl: string;
}

export const environment: Environment = {
    production: true,
    baseUrl: '/backend'
};
