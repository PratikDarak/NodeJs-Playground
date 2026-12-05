use('shop-sales');

// Q1: Which sales were made at store A?
// db.sales.aggregate([
// 	{
// 		$match: {
// 			store: 'A',
// 		},
// 	}
// ]);

// Q2: What are all the sales, ordered from most recent to oldest?
// db.sales.aggregate([
// 	{
// 		$sort: {
// 			date: -1,
// 		},
// 	},
// ]);

// Q3: What are the two most recent sales?
// db.sales.aggregate([
// 	{
// 		$sort: {
// 			date: -1,
// 		},
// 	},
// 	{
// 		$limit: 2,
// 	},
// ]);

// Q4: How many units of each item have been sold in total?
// db.sales.aggregate([
// 	{
// 		$group: {
// 			_id: '$item',
// 			totalQuantity: {
// 				$sum: '$quantity',
// 			},
// 		},
// 	},
// ]);

// Q5: How many units of each category were sold at each store?
// db.sales.aggregate([
// 	{
// 		$group: {
// 			_id: {
// 				store: '$store',
// 				category: '$category',
// 			},
// 			totalQuantity: {
// 				$sum: '$quantity',
// 			},
// 		},
// 	},
// ]);

// Q6: What is the total revenue (price * quantity) across all sales?
// db.sales.aggregate([
// 	{
// 		$group: {
// 			_id: null,
// 			totalRevenue: {
// 				$sum: {
// 					$multiply: ['$price', '$quantity'],
// 				},
// 			},
// 		},
// 	},
// ]);

// Q7: What is the revenue for each individual sale, added to its existing fields?
// db.sales.aggregate([
// 	{
// 		$addFields: {
// 			revenue: {
// 				$multiply: ['$price', '$quantity'],
// 			},
// 		},
// 	},
// ]);

// Q8: What is the average quantity sold per sale, for each store?
// db.sales.aggregate([
// 	{
// 		$group: {
// 			_id: '$store',
// 			avgQuantity: {
// 				$avg: '$quantity',
// 			},
// 		},
// 	},
// ]);

// Q9: Which sales happened on or after 2 June 2024?
// db.sales.aggregate([
// 	{
// 		$match: {
// 			date: {
// 				$gte: ISODate('2024-06-02T00:00:00Z'),
// 			},
// 		},
// 	},
// ]);

// Q10: Who bought each item - what are the item, store and date of each sale, alongside the buyer's name?
// db.sales.aggregate([
// 	{
// 		$lookup: {
// 			from: 'customers',
// 			localField: 'customer_id',
// 			foreignField: '_id',
// 			as: 'customer',
// 		},
// 	},
// 	{
// 		$unwind: '$customer',
// 	},
// 	{
// 		$project: {
// 			item: 1,
// 			store: 1,
// 			customerName: '$customer.name',
// 			date: 1,
// 		},
// 	},
// ]);

// Q11: Which sales were made by loyal customers, and who were they?
// db.sales.aggregate([
// 	{
// 		$lookup: {
// 			from: 'customers',
// 			localField: 'customer_id',
// 			foreignField: '_id',
// 			as: 'customer',
// 		},
// 	},
// 	{
// 		$unwind: '$customer',
// 	},
// 	{
// 		$match: {
// 			'customer.loyalty': true,
// 		},
// 	},
// 	{
// 		$project: {
// 			item: 1,
// 			store: 1,
// 			customerName: '$customer.name',
// 			date: 1,
// 			loyalty: '$customer.loyalty',
// 		},
// 	},
// ]);

// Q12: How many units were sold to loyal customers versus non-loyal customers?
// db.sales.aggregate([
// 	{
// 		$lookup: {
// 			from: 'customers',
// 			localField: 'customer_id',
// 			foreignField: '_id',
// 			as: 'customer',
// 		},
// 	},
// 	{
// 		$unwind: '$customer',
// 	},
// 	{
// 		$group: {
// 			_id: '$customer.loyalty',
// 			totalQuantity: {
// 				$sum: '$quantity',
// 			},
// 		},
// 	},
// ]);

// Q13: How many units were sold on each calendar day?
// db.sales.aggregate([
// 	{
// 		$group: {
// 			_id: {
// 				$dateToString: {
// 					format: '%Y-%m-%d',
// 					date: '$date',
// 				},
// 			},
// 			totalQuantity: {
// 				$sum: '$quantity',
// 			},
// 		},
// 	},
// ]);

// Q14: How are sales spread across quantity ranges (0-5, 6-9, 10-19, 20+), and which items fall in each range?
db.sales.aggregate([
	{
		$bucket: {
			groupBy: '$quantity',
			boundaries: [0, 6, 10, 20],
			default: 'Other',
			output: {
				count: {
					$sum: 1,
				},
				items: {
					$push: '$item',
				},
			},
		},
	},
]);
