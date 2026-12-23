<?php $u=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);$d=$_SERVER['DOCUMENT_ROOT'];
if($u==='/api/precio.php'){header('Content-Type: application/json');echo '{"ok":true,"precio":11000,"suc":7000}';return true;}
if(is_file("$d$u.html")){header('Content-Type: text/html; charset=utf-8');readfile("$d$u.html");return true;} return false;
