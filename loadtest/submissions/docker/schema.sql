create table orders (id int primary key, total int not null);
insert into orders select n, n from generate_series(1, 100) n;
