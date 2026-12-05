use('shop-sales-2');

// Q1: In a single pass over the sales, what is the revenue per category (highest first), how are sales spread across quantity ranges, and which items are sold most often?
// db.sales.aggregate([
// 	{
// 		$facet: {
// 			revenueByCategory: [
// 				{
// 					$group: {
// 						_id: '$category',
// 						totalRevenue: {
// 							$sum: {
// 								$multiply: ['$price', '$quantity'],
// 							},
// 						},
// 					},
// 				},
// 				{
// 					$sort: {
// 						totalRevenue: -1,
// 					},
// 				},
// 			],
// 			quantityBuckets: [
// 				{
// 					$bucket: {
// 						groupBy: '$quantity',
// 						boundaries: [1, 6, 11, 100],
// 						default: 'Other',
// 						output: {
// 							count: {
// 								$sum: 1,
// 							},
// 							items: {
// 								$push: '$item',
// 							},
// 						},
// 					},
// 				},
// 			],
// 			topItems: [
// 				{
// 					$sortByCount: '$item',
// 				},
// 			],
// 		},
// 	},
// ]);

// Q2: What does each sale look like when it is flattened together with its customer's details (name, age, loyalty, region) plus a computed revenue?
// db.sales.aggregate([
// 	{
// 		$lookup: {
// 			from: 'customers',
// 			localField: 'customer_id',
// 			foreignField: '_id',
// 			as: 'customerInfo',
// 		},
// 	},
// 	{
// 		$unwind: '$customerInfo',
// 	},
// 	{
// 		$replaceRoot: {
// 			newRoot: {
// 				$mergeObjects: [
// 					'$customerInfo',
// 					{
// 						item: '$item',
// 						category: '$category',
// 						store: '$store',
// 						revenue: {
// 							$multiply: ['$price', '$quantity'],
// 						},
// 					},
// 				],
// 			},
// 		},
// 	},
// 	{
// 		$unset: '_id',
// 	},
// ]);

// Q3: For each store, what is the total revenue and the list of revenue amounts for its individual sales?
// db.sales.aggregate([
// 	{
// 		$group: {
// 			_id: '$store',
// 			salesData: {
// 				$push: {
// 					price: '$price',
// 					quantity: '$quantity',
// 				},
// 			},
// 		},
// 	},
// 	{
// 		$project: {
// 			store: '$_id',
// 			_id: 0,
// 			totalRevenue: {
// 				$reduce: {
// 					input: '$salesData',
// 					initialValue: 0,
// 					in: {
// 						$add: [
// 							'$$value',
// 							{
// 								$multiply: ['$$this.price', '$$this.quantity'],
// 							},
// 						],
// 					},
// 				},
// 			},
// 			itemRevenueList: {
// 				$map: {
// 					input: '$salesData',
// 					as: 's',
// 					in: {
// 						$multiply: ['$$s.price', '$$s.quantity'],
// 					},
// 				},
// 			},
// 		},
// 	},
// ]);

// Q4: If sales are classified into value tiers (Bronze under 50, Silver under 100, Gold 100 or more), how many sales fall in each tier and what is the average age of the customers in each tier?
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
// 		$addFields: {
// 			tier: {
// 				$switch: {
// 					branches: [
// 						{
// 							case: {
// 								$lt: [{ $multiply: ['$price', '$quantity'] }, 50],
// 							},
// 							then: 'Bronze',
// 						},
// 						{
// 							case: {
// 								$lt: [{ $multiply: ['$price', '$quantity'] }, 100],
// 							},
// 							then: 'Silver',
// 						},
// 					],
// 					default: 'Gold',
// 				},
// 			},
// 		},
// 	},
// 	{
// 		$facet: {
// 			tierCount: [
// 				{
// 					$group: {
// 						_id: '$tier',
// 						count: {
// 							$sum: 1,
// 						},
// 					},
// 				},
// 			],
// 			averageAgePerTier: [
// 				{
// 					$group: {
// 						_id: '$tier',
// 						avgAge: {
// 							$avg: '$customer.age',
// 						},
// 					},
// 				},
// 			],
// 		},
// 	},
// ]);

// Q5: Which fields exist across the sales documents, how often does each appear, and what are two example values for each field?
db.sales.aggregate([
	{
		$project: {
			fields: {
				$objectToArray: '$$ROOT',
			},
		},
	},
	{
		$unwind: '$fields',
	},
	{
		$group: {
			_id: '$fields.k',
			occurrences: {
				$sum: 1,
			},
			sampleValues: {
				$push: '$fields.v',
			},
		},
	},
	{
		$project: {
			_id: 0,
			fieldName: '$_id',
			occurrences: 1,
			sampleValues: {
				$slice: ['$sampleValues', 2],
			},
		},
	},
]);
