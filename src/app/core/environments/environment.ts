export interface Environment {
    production: boolean;
    baseUrl: string; // not optional
}
export const environment: Environment = {
    production: false,
    baseUrl: 'http://localhost:5238'
};


// export const environment = {
//     baseUrl: 'http://localhost:5238'
// }