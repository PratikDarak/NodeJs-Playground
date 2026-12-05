use('pizza-orders');

/*
 * MongoDB query exercise - pizza orders
 * =====================================
 *
 * Setup: run 03-sample-data-seeding.mongodb.js first, then work through the
 * questions in this file.
 *
 * Collections
 * -----------
 * customers: { name, city, age, loyalty, joined }
 * orders:    { pizza, size, quantity, unitPrice, toppings[], date, delivered,
 *              rating, customer_id }
 *            rating is missing on 2 of the 12 orders.
 *
 * Facts for checking your work
 * ----------------------------
 * 7 customers, 12 orders, 22 units sold, 207 total revenue.
 *
 * How to use
 * ----------
 * Every question ends with a commented aggregate call. Write your pipeline
 * stages inside it, uncomment those lines, and run the block.
 *
 * Hints for every question are collected at the top of this file, below.
 *
 * Difficulty: warm-up -> grouping -> joins -> arrays -> advanced.
 */

/*
 * Hints - refer to these only if you get stuck
 * --------------------------------------------
 * Q1:  $sort on the date field.
 * Q2:  $match on the boolean delivered field.
 * Q3:  $match with $or, then $project.
 * Q4:  $match with $gte and $lte on ISODate values, then $sort, then $project.
 * Q5:  $sort, $limit, $project.
 * Q6:  $group on $pizza (or db.orders.distinct), then $sort, then $project.
 * Q7:  $match with $lt on joined, then $sort, then $project.
 * Q8:  $group with _id: null, and $sum over $multiply.
 * Q9:  $group with $sum: 1 and $sum over $multiply, then $sort (add $project
 *      if you want to rename _id to pizza).
 * Q10: $group with $sum and $avg, then $sort.
 * Q11: $avg ignores missing values, then $round, then $sort.
 * Q12: $dateToString inside $group._id, then $sort.
 * Q13: $dateToString with '%Y-%m', and two accumulators in $group.
 * Q14: $lookup, $unwind, $project.
 * Q15: $lookup, $unwind, then $match on 'customer.loyalty'.
 * Q16: $lookup, $unwind, then $group by '$customer.city'.
 * Q17: start from db.customers, $lookup the orders, then $match the joined
 *      array with $size: 0.
 * Q18: $lookup, $unwind, $group (use $first for name/city, $sum: 1, $sum and
 *      $avg), then $project, $sort, $limit.
 * Q19: $unwind '$toppings', then $group (or $sortByCount), then $sort.
 * Q20: $project with $size, then $match, then $sort.
 * Q21: $match on the array field directly.
 * Q22: $bucket with boundaries [1, 2, 3, 5] and default '5+'. Boundaries are
 *      inclusive lower bounds and exclusive upper bounds.
 * Q23: $facet with three independent sub-pipelines. The toppings report
 *      needs its own $unwind inside the facet.
 * Q24: $lookup, $unwind, $addFields with $switch, then $group with $avg.
 * Q25: $project with $objectToArray: '$$ROOT', $unwind, $group, $slice.
 */

// ---------------------------------------------------------------------------
// Part 1 - Warm-up: filter, sort and project
// ---------------------------------------------------------------------------

// Q1 [Easy] - Newest first
// List every order with the most recent order first. Return all fields.

// db.orders.aggregate([
// 	{
// 		$sort: {
// 			date: -1,
// 		},
// 	},
// ]);

// Q2 [Easy] - Pending deliveries
// The kitchen wants to see every order that has not been delivered yet.
// Return the complete order documents.

// db.orders.aggregate([
// 	{
// 		$match: {
// 			delivered: false,
// 		},
// 	},
// ]);

// Q3 [Easy] - Big orders
// A "big order" is either size 'Large' or has a quantity of at least 3.
// Return only pizza, size, quantity and date for those orders.

// db.orders.aggregate([
// 	{
// 		$match: {
// 			$or: [
// 				{
// 					size: 'Large',
// 				},
// 				{
// 					quantity: {
// 						$gte: 3,
// 					},
// 				},
// 			],
// 		},
// 	},
// 	{
// 		$project: {
// 			pizza: 1,
// 			size: 1,
// 			quantity: 1,
// 			date: 1,
// 			_id: 0,
// 		},
// 	},
// ]);

// Q4 [Easy] - A week of orders
// Which orders were placed from 5 July 2024 through 10 July 2024, with both
// days included? Return pizza, date and delivered, oldest order first.

// db.orders.aggregate([
// 	{
// 		$match: {
// 			$and: [
// 				{
// 					date: {
// 						$gte: ISODate('2024-07-05T00:00:00Z'),
// 					},
// 				},
// 				{
// 					date: {
// 						$lt: ISODate('2024-07-11T00:00:00Z'),
// 					},
// 				},
// 			],
// 		},
// 	},
// 	{
// 		$sort: {
// 			date: 1,
// 		},
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			pizza: 1,
// 			date: 1,
// 			delivered: 1,
// 		},
// 	},
// ]);

// Q5 [Easy] - Three most recent
// Return the three most recent orders, showing only pizza, size and date.

// db.orders.aggregate([
// 	{
// 		$sort: {
// 			date: -1,
// 		},
// 	},
// 	{
// 		$limit: 3,
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			pizza: 1,
// 			size: 1,
// 			date: 1,
// 		},
// 	},
// ]);

// Q6 [Easy] - The menu
// What pizzas appear in the orders collection? Return each pizza name once,
// sorted alphabetically, as documents shaped like { pizza: '...' }.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: '$pizza',
// 		},
// 	},
// 	{
// 		$sort: {
// 			pizza: 1,
// 		},
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			pizza: '$_id',
// 		},
// 	},
// ]);

// Alternate solution:
// db.orders
// 	.distinct('pizza')
// 	.sort()
// 	.map((p) => ({ pizza: p }));

// Q7 [Easy] - Early members
// Which customers joined before 2023? Return name and joined, with the most
// recent join date first.

// db.customers.aggregate([
// 	{
// 		$match: {
// 			joined: {
// 				$lt: ISODate('2023-01-01T00:00:00Z'),
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			joined: -1,
// 		},
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			name: 1,
// 			joined: 1,
// 		},
// 	},
// ]);

// ---------------------------------------------------------------------------
// Part 2 - Grouping and calculations
// ---------------------------------------------------------------------------

// Q8 [Medium] - Total revenue
// An order's revenue is quantity * unitPrice. What is the total revenue
// across all orders? Return a single document with one field, totalRevenue.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: null,
// 			totalRevenue: {
// 				$sum: {
// 					$multiply: ['$quantity', '$unitPrice'],
// 				},
// 			},
// 		},
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			totalRevenue: 1,
// 		},
// 	},
// ]);

// Q9 [Medium] - Revenue per pizza
// For each pizza, how many orders were placed and how much revenue did it
// generate? Return pizza, orderCount and revenue, highest revenue first.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: '$pizza',
// 			orderCount: {
// 				$sum: 1,
// 			},
// 			revenue: {
// 				$sum: {
// 					$multiply: ['$quantity', '$unitPrice'],
// 				},
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			revenue: -1,
// 		},
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			pizza: '$_id',
// 			orderCount: 1,
// 			revenue: 1,
// 		},
// 	},
// ]);

// Q10 [Medium] - Size report
// For each pizza size, report totalQuantity (units sold) and avgUnitPrice.
// Sort by totalQuantity ascending.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: '$size',
// 			totalQuantity: {
// 				$sum: '$quantity',
// 			},
// 			avgUnitPrice: {
// 				$avg: '$unitPrice',
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			totalQuantity: 1,
// 		},
// 	},
// ]);

// Q11 [Medium] - Ratings
// What is the average rating for each pizza? Two orders have no rating at
// all: those orders must not be counted as a rating of 0. Round the average
// to 2 decimal places and sort best-rated first.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: '$pizza',
// 			avgRating: {
// 				$avg: '$rating',
// 			},
// 		},
// 	},
// 	{
// 		$project: {
// 			avgRating: {
// 				$round: ['$avgRating', 2],
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			avgRating: -1,
// 		},
// 	},
// ]);

// Q12 [Medium] - Daily sales
// How many units were sold on each calendar day? Return day (formatted
// 'YYYY-MM-DD') and units, with the oldest day first.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: {
// 				$dateToString: {
// 					format: '%Y-%m-%d',
// 					date: '$date',
// 				},
// 			},
// 			units: {
// 				$sum: '$quantity',
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			_id: 1,
// 		},
// 	},
// 	{
// 		$project: {
// 			_id: 0,
// 			day: '$_id',
// 			units: 1,
// 		},
// 	},
// ]);

// Q13 [Medium] - Monthly revenue
// Show revenue and orderCount for each month (formatted 'YYYY-MM'), in
// chronological order.

// db.orders.aggregate([
// 	{
// 		$group: {
// 			_id: {
// 				$dateToString: {
// 					format: '%Y-%m',
// 					date: '$date',
// 				},
// 			},
// 			revenue: {
// 				$sum: {
// 					$multiply: ['$quantity', '$unitPrice'],
// 				},
// 			},
// 			orderCount: {
// 				$sum: 1,
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			_id: 1,
// 		},
// 	},
// ]);

// ---------------------------------------------------------------------------
// Part 3 - Joining collections
// ---------------------------------------------------------------------------

// Q14 [Medium] - Who ordered what
// For every order, show pizza, date, and the customer's name and city as flat
// fields (customerName and city), not as a nested object. Sort by date
// ascending.

// db.orders.aggregate([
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
// 					{
// 						pizza: '$pizza',
// 						date: '$date',
// 					},
// 					{
// 						customerName: '$customerInfo.name',
// 						city: '$customerInfo.city',
// 					},
// 				],
// 			},
// 		},
// 	},
// 	{
// 		$sort: {
// 			date: 1,
// 		},
// 	},
// ]);

// Q15 [Medium] - Loyal customers only
// Which orders came from loyal customers? Return pizza, quantity, the
// customer's name and the order date.

db.orders.aggregate([{}]);

// Q16 [Medium] - Revenue by city
// How much revenue was generated in each city? Return city and revenue,
// highest first.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// Q17 [Hard] - Silent customers
// Which customers have never placed an order? Return name and city.
//
// db.customers.aggregate([
// 	// your pipeline here
// ]);

// Q18 [Hard] - Leaderboard
// Build a leaderboard of the customers who have ordered: name, city,
// orderCount, totalRevenue and avgOrderRevenue. Sort by totalRevenue
// descending, then name ascending, and return only the top 3.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// ---------------------------------------------------------------------------
// Part 4 - Working with arrays
// ---------------------------------------------------------------------------

// Q19 [Medium] - Topping popularity
// Which toppings are used most often across all orders? Return topping and
// uses, most used first.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// Q20 [Medium] - Loaded pizzas
// Which orders have more than 3 toppings? Return pizza and toppingCount,
// largest first.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// Q21 [Easy-Medium] - Hold the pineapple
// Which orders include pineapple as a topping? Return pizza, size, date and
// the full toppings array.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// ---------------------------------------------------------------------------
// Part 5 - Advanced pipelines
// ---------------------------------------------------------------------------

// Q22 [Hard] - Quantity buckets
// Group orders by quantity: exactly 1, exactly 2, 3 to 4, and 5 or more.
// For each group return count and pizzas (the list of pizza names in it).
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// Q23 [Hard] - One-pass dashboard
// In a single aggregation, produce three reports at once:
//   revenueByPizza: pizza and revenue, highest revenue first
//   ordersBySize:   size and orderCount
//   topToppings:    the 3 most used toppings with topping and uses
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// Q24 [Hard] - Value tiers
// Classify every order by revenue (quantity * unitPrice):
//   under 15          -> 'Small'
//   15 up to under 30 -> 'Medium'
//   30 or more        -> 'Large'
// Then, for each tier, report orderCount, avgRating (ignore missing ratings)
// and avgCustomerAge. Sort the tiers alphabetically.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);

// Q25 [Hard] - Schema discovery
// Inspect the orders collection: which field names exist, how often each one
// appears, and up to two example values per field. Sort by occurrences
// descending.
//
// db.orders.aggregate([
// 	// your pipeline here
// ]);
