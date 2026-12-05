use('pizza-orders');

// Reset first so every run of this file produces exactly the same data.
db.orders.drop();
db.customers.drop();

// customers collection
const customers = [
	{
		name: 'Maya',
		city: 'Mumbai',
		age: 24,
		loyalty: true,
		joined: ISODate('2023-01-15T00:00:00Z'),
	},
	{
		name: 'Arjun',
		city: 'Delhi',
		age: 31,
		loyalty: false,
		joined: ISODate('2023-03-22T00:00:00Z'),
	},
	{
		name: 'Sofia',
		city: 'Mumbai',
		age: 28,
		loyalty: true,
		joined: ISODate('2022-11-05T00:00:00Z'),
	},
	{
		name: 'Liam',
		city: 'Bangalore',
		age: 35,
		loyalty: false,
		joined: ISODate('2024-02-10T00:00:00Z'),
	},
	{
		name: 'Nina',
		city: 'Delhi',
		age: 22,
		loyalty: true,
		joined: ISODate('2023-08-30T00:00:00Z'),
	},
	{
		name: 'Omar',
		city: 'Bangalore',
		age: 41,
		loyalty: false,
		joined: ISODate('2022-06-18T00:00:00Z'),
	},
	{
		name: 'Priya',
		city: 'Mumbai',
		age: 26,
		loyalty: false,
		joined: ISODate('2024-04-02T00:00:00Z'),
	},
];

// Insert and capture inserted _ids
const customerInsertResult = db.customers.insertMany(customers);
const customerIds = customerInsertResult.insertedIds;

// orders collection
// rating is intentionally missing on two orders (the undelivered ones).
const orders = [
	{
		pizza: 'Margherita',
		size: 'Medium',
		quantity: 2,
		unitPrice: 8,
		toppings: ['cheese', 'basil'],
		date: ISODate('2024-07-01T19:30:00Z'),
		delivered: true,
		rating: 5,
		customer_id: customerIds[0],
	},
	{
		pizza: 'Pepperoni',
		size: 'Large',
		quantity: 1,
		unitPrice: 12,
		toppings: ['cheese', 'pepperoni'],
		date: ISODate('2024-07-02T20:15:00Z'),
		delivered: true,
		rating: 4,
		customer_id: customerIds[1],
	},
	{
		pizza: 'Veggie Supreme',
		size: 'Medium',
		quantity: 3,
		unitPrice: 10,
		toppings: ['cheese', 'peppers', 'olives', 'onion'],
		date: ISODate('2024-07-02T13:05:00Z'),
		delivered: true,
		rating: 5,
		customer_id: customerIds[2],
	},
	{
		pizza: 'Margherita',
		size: 'Small',
		quantity: 1,
		unitPrice: 6,
		toppings: ['cheese', 'basil'],
		date: ISODate('2024-07-05T12:40:00Z'),
		delivered: false,
		customer_id: customerIds[3],
	},
	{
		pizza: 'Hawaiian',
		size: 'Large',
		quantity: 2,
		unitPrice: 13,
		toppings: ['cheese', 'pineapple', 'ham'],
		date: ISODate('2024-07-06T21:00:00Z'),
		delivered: true,
		rating: 4,
		customer_id: customerIds[0],
	},
	{
		pizza: 'Pepperoni',
		size: 'Medium',
		quantity: 2,
		unitPrice: 9,
		toppings: ['cheese', 'pepperoni'],
		date: ISODate('2024-07-08T18:25:00Z'),
		delivered: true,
		rating: 5,
		customer_id: customerIds[4],
	},
	{
		pizza: 'Veggie Supreme',
		size: 'Large',
		quantity: 1,
		unitPrice: 14,
		toppings: ['cheese', 'peppers', 'olives', 'onion', 'mushroom'],
		date: ISODate('2024-07-09T19:10:00Z'),
		delivered: true,
		rating: 3,
		customer_id: customerIds[5],
	},
	{
		pizza: 'Margherita',
		size: 'Medium',
		quantity: 1,
		unitPrice: 8,
		toppings: ['cheese', 'basil'],
		date: ISODate('2024-07-11T20:45:00Z'),
		delivered: true,
		rating: 5,
		customer_id: customerIds[2],
	},
	{
		pizza: 'Hawaiian',
		size: 'Medium',
		quantity: 2,
		unitPrice: 10,
		toppings: ['cheese', 'pineapple', 'ham'],
		date: ISODate('2024-07-12T17:30:00Z'),
		delivered: false,
		customer_id: customerIds[1],
	},
	{
		pizza: 'Pepperoni',
		size: 'Small',
		quantity: 5,
		unitPrice: 7,
		toppings: ['cheese', 'pepperoni'],
		date: ISODate('2024-07-14T13:20:00Z'),
		delivered: true,
		rating: 3,
		customer_id: customerIds[4],
	},
	{
		pizza: 'Veggie Supreme',
		size: 'Medium',
		quantity: 1,
		unitPrice: 10,
		toppings: ['cheese', 'peppers', 'olives', 'onion'],
		date: ISODate('2024-06-21T19:00:00Z'),
		delivered: true,
		rating: 4,
		customer_id: customerIds[3],
	},
	{
		pizza: 'Pepperoni',
		size: 'Large',
		quantity: 1,
		unitPrice: 12,
		toppings: ['cheese', 'pepperoni'],
		date: ISODate('2024-06-25T20:30:00Z'),
		delivered: true,
		rating: 5,
		customer_id: customerIds[5],
	},
];

db.orders.insertMany(orders);
