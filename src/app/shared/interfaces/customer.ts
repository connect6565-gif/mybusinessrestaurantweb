export interface ICustomer {
    customerId: number;
    customerName: string;
    email: string;
    phone: string;
    customerAddress: string;
    city?: string | null;
    customerStatusId: number;
    notes: string;
}
