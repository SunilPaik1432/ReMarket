from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute("""
    CREATE TABLE users(id serial PRIMARY KEY,name varchar(60) NOT NULL,email varchar(254) UNIQUE NOT NULL,password text NOT NULL,admin boolean NOT NULL DEFAULT false);
    CREATE TABLE sessions(digest text PRIMARY KEY,uid int NOT NULL REFERENCES users,expires timestamptz NOT NULL);
    CREATE TABLE categories(id serial PRIMARY KEY,name text UNIQUE NOT NULL);
    INSERT INTO categories(name) VALUES ('Electronics'),('Furniture'),('Outdoors'),('Home'),('Music'),('Accessories');
    CREATE TABLE listings(id serial PRIMARY KEY,seller int NOT NULL REFERENCES users,category int NOT NULL REFERENCES categories,title varchar(100) NOT NULL,description varchar(2000) NOT NULL,price bigint NOT NULL CHECK(price BETWEEN 1 AND 999999999),city varchar(60) NOT NULL,condition text NOT NULL CHECK(condition IN ('Like new','Good','Fair')),status text NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN ('AVAILABLE','RESERVED','SOLD')),hidden boolean NOT NULL DEFAULT false,created timestamptz NOT NULL DEFAULT now());
    CREATE INDEX catalog ON listings(category,price) WHERE NOT hidden;
    CREATE INDEX inventory ON listings(seller);
    CREATE TABLE images(id serial PRIMARY KEY,listing int NOT NULL REFERENCES listings,path text UNIQUE NOT NULL);
    CREATE INDEX gallery ON images(listing);
    CREATE TABLE offers(id serial PRIMARY KEY,listing int NOT NULL REFERENCES listings,buyer int NOT NULL REFERENCES users,amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 999999999),status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','REJECTED','CLOSED')),created timestamptz NOT NULL DEFAULT now());
    CREATE UNIQUE INDEX winner ON offers(listing) WHERE status='ACCEPTED';
    CREATE UNIQUE INDEX active_bid ON offers(listing,buyer) WHERE status='PENDING';
    CREATE INDEX bids ON offers(buyer);
    CREATE TABLE conversations(id serial PRIMARY KEY,listing int NOT NULL REFERENCES listings,buyer int NOT NULL REFERENCES users,UNIQUE(listing,buyer));
    CREATE TABLE messages(id serial PRIMARY KEY,conversation int NOT NULL REFERENCES conversations,sender int NOT NULL REFERENCES users,body varchar(2000) NOT NULL,created timestamptz NOT NULL DEFAULT now());
    CREATE INDEX history ON messages(conversation,id);
    CREATE TABLE favourites(uid int REFERENCES users,listing int REFERENCES listings,PRIMARY KEY(uid,listing));
    CREATE TABLE reports(id serial PRIMARY KEY,listing int NOT NULL REFERENCES listings,reporter int NOT NULL REFERENCES users,reason varchar(500) NOT NULL,created timestamptz NOT NULL DEFAULT now(),UNIQUE(listing,reporter));
    """)


def downgrade():
    op.execute(
        "DROP TABLE reports,favourites,messages,conversations,offers,images,listings,categories,sessions,users"
    )
