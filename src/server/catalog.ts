import type { Option } from '../shared/pricing';
import { db, type Queryable } from './db';

export type ProductOption = Option & { ingredientId: number | null; ingredientQty: number };

export async function getProducts(q: Queryable = db, includeArchived = false) {
  const [products, options] = [
    await q.query(`SELECT p.id, p.name, p.description, p.price, p.image_url AS "imageUrl", p.art, p.diet,
        p.vegan_option AS "veganOption", p.allergens, p.available, p.archived, p.special, p.bestseller, p.collection,
        p.category_id AS "categoryId", c.name AS category
      FROM products p JOIN categories c ON c.id = p.category_id
      ${includeArchived ? '' : 'WHERE NOT p.archived'} ORDER BY c.sort, p.id`),
    await q.query(`SELECT id, product_id AS "productId", group_name AS "group", name, price_delta AS price, multi,
        is_default AS "isDefault", allergen, ingredient_id AS "ingredientId", ingredient_qty AS "ingredientQty"
      FROM product_options ORDER BY sort, id`),
  ];
  return products.rows.map((p) => ({ ...p, options: options.rows.filter((o) => o.productId === p.id) as ProductOption[] }));
}
