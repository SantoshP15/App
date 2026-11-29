import mysql.connector

def get_db_connection():

    conn = mysql.connector.connect(
        host="localhost",
        user="root",
        password="untitled09",
        database="OfficeDB"
    )

    return conn

if __name__ == "__main__":
    conn = get_db_connection()

    if conn.is_connected():
        print("MySQL Connected Successfully!")

    conn.close()