export interface Review {

    id: string;
    review: string;
    rating: number;
    productId: string;
    user: {
        id: string;
        name: string;
    };
    createdAt: string;
    updatedAt: string;
}
