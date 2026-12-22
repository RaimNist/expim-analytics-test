-- Core relational schema. Monetary values are integer kopecks.
-- Compatible with PostgreSQL and SQLite (application supplies IDs).
CREATE TABLE products (
    id TEXT PRIMARY KEY NOT NULL,
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
);

CREATE TABLE marketplace_accounts (
    id TEXT PRIMARY KEY NOT NULL,
    marketplace TEXT NOT NULL CHECK (marketplace IN ('Ozon', 'WB')),
    external_account_id TEXT NOT NULL,
    UNIQUE (marketplace, external_account_id)
);

CREATE TABLE marketplace_listings (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL REFERENCES marketplace_accounts(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    external_product_id TEXT NOT NULL,
    UNIQUE (account_id, external_product_id)
);

CREATE TABLE source_operations (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL REFERENCES marketplace_accounts(id),
    operation_kind TEXT NOT NULL,
    external_operation_id TEXT NOT NULL,
    source_version TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    UNIQUE (account_id, operation_kind, external_operation_id)
);

CREATE TABLE source_revisions (
    operation_id TEXT NOT NULL REFERENCES source_operations(id),
    revision_no INTEGER NOT NULL CHECK (revision_no > 0),
    payload TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    received_at TIMESTAMP NOT NULL,
    PRIMARY KEY (operation_id, revision_no)
);

CREATE TABLE receipt_lots (
    id TEXT PRIMARY KEY NOT NULL,
    product_id TEXT NOT NULL REFERENCES products(id),
    received_on DATE NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost BIGINT NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE sales (
    id TEXT PRIMARY KEY NOT NULL,
    listing_id TEXT NOT NULL REFERENCES marketplace_listings(id),
    source_operation_id TEXT UNIQUE REFERENCES source_operations(id),
    sold_on DATE NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price BIGINT NOT NULL CHECK (unit_price >= 0)
);

CREATE TABLE fifo_allocations (
    sale_id TEXT NOT NULL REFERENCES sales(id),
    lot_id TEXT NOT NULL REFERENCES receipt_lots(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost BIGINT NOT NULL CHECK (unit_cost >= 0),
    PRIMARY KEY (sale_id, lot_id)
);

CREATE TABLE sale_returns (
    id TEXT PRIMARY KEY NOT NULL,
    sale_id TEXT NOT NULL REFERENCES sales(id),
    source_operation_id TEXT UNIQUE REFERENCES source_operations(id),
    returned_on DATE NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    refund_amount BIGINT NOT NULL CHECK (refund_amount >= 0)
);

CREATE TABLE return_allocations (
    return_id TEXT NOT NULL REFERENCES sale_returns(id),
    sale_id TEXT NOT NULL,
    lot_id TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    restock_quantity INTEGER NOT NULL CHECK (
        restock_quantity >= 0 AND restock_quantity <= quantity
    ),
    unit_cost BIGINT NOT NULL CHECK (unit_cost >= 0),
    FOREIGN KEY (sale_id, lot_id)
        REFERENCES fifo_allocations(sale_id, lot_id),
    PRIMARY KEY (return_id, lot_id)
);

CREATE TABLE financial_operations (
    id TEXT PRIMARY KEY NOT NULL,
    listing_id TEXT NOT NULL REFERENCES marketplace_listings(id),
    sale_id TEXT REFERENCES sales(id),
    source_operation_id TEXT UNIQUE REFERENCES source_operations(id),
    operation_on DATE NOT NULL,
    category TEXT NOT NULL,
    amount BIGINT NOT NULL
);

CREATE TABLE import_runs (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL REFERENCES marketplace_accounts(id),
    dataset TEXT NOT NULL,
    requested_from DATE NOT NULL,
    requested_to DATE NOT NULL,
    cursor TEXT,
    status TEXT NOT NULL CHECK (status IN ('running', 'complete', 'failed')),
    item_count INTEGER NOT NULL CHECK (item_count >= 0),
    started_at TIMESTAMP NOT NULL,
    completed_at TIMESTAMP
);

CREATE INDEX receipts_product_order ON receipt_lots (product_id, received_on, id);
CREATE INDEX sales_listing_date ON sales (listing_id, sold_on, id);
CREATE INDEX sales_date ON sales (sold_on);
CREATE INDEX fifo_lot ON fifo_allocations (lot_id);
CREATE INDEX returns_date ON sale_returns (returned_on);
CREATE INDEX returns_sale ON sale_returns (sale_id);
CREATE INDEX return_allocations_lot ON return_allocations (lot_id);
CREATE INDEX expense_date ON financial_operations (operation_on, listing_id);
CREATE INDEX expense_sale ON financial_operations (sale_id);
