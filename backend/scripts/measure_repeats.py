"""Sets SAME_QUESTION in engines/question_check.py: how alike the embedding
model finds the same question in other words, against different questions on the
same subject. Run: python -m scripts.measure_repeats"""
import numpy as np

from engines import question_check
from rag.vector_store import QuestionVectorStore

SAME = [
    ("Checkout traffic jumps twentyfold in the first minute of a sale. A region fails mid-sale. How do you keep carts?",
     "In a flash sale, load rises 20x within sixty seconds and one region goes down. How do you make sure no cart is lost?"),
    ("Your rate limiter keeps counters in one Redis. It dies at peak. What do callers see, and what should they see?",
     "All API quota counters live in a single Redis node that crashes at the busiest hour. What happens to requests, and what ought to?"),
    ("A fraud model's precision fell from 92% to 70% in a week with no deploy. How do you find out why?",
     "Nothing was released, yet your fraud classifier dropped from 92 to 70 percent precision in seven days. How would you track down the cause?"),
    ("You must split a 4 TB orders table by customer while it takes writes. How do you move it without losing one?",
     "A live 4 TB table of orders needs sharding by customer. Describe the move such that no write goes missing."),
    ("Two workers sometimes pay the same invoice twice. How do you stop it without a global lock?",
     "The same invoice occasionally gets paid by two workers at once. How do you prevent that with no global lock?"),
    ("Your tech lead wants to skip load tests to hit Friday's date and you think it will fail. What do you do?",
     "The lead engineer plans to drop load testing to ship by Friday; you expect an outage. How do you handle it?"),
    ("A search page sends a request per keystroke and old results overwrite new ones. How do you fix it?",
     "Every key press in the search box fires a request, and late replies replace newer ones. What is your fix?"),
    ("A nightly job reads 300 GB on a machine with 16 GB of memory and must find duplicate records. How?",
     "You have 16 GB of RAM and a 300 GB file each night, and need to spot repeated records. How do you do it?"),
]
DIFFERENT = [
    ("Your rate limiter keeps counters in one Redis. It dies at peak. What do callers see, and what should they see?",
     "Your rate limiter runs in five regions that share quotas. One is cut off. How wrong may a customer's limit be?"),
    ("A fraud model's precision fell from 92% to 70% in a week with no deploy. How do you find out why?",
     "A fraud model must answer in 5 ms and the best one takes 40. What do you ship?"),
    ("You must split a 4 TB orders table by customer while it takes writes. How do you move it without losing one?",
     "One customer makes 30% of all orders and their shard is overloaded. What do you change?"),
    ("Two workers sometimes pay the same invoice twice. How do you stop it without a global lock?",
     "Invoices are paid by a provider that times out, and you can't tell if the payment went through. What do you do next?"),
    ("Your tech lead wants to skip load tests to hit Friday's date and you think it will fail. What do you do?",
     "Your own change caused Friday's outage and another team is being blamed for it. What do you do on Monday?"),
    ("A search page sends a request per keystroke and old results overwrite new ones. How do you fix it?",
     "A search page freezes for two seconds when 50,000 results arrive. How do you find the cause and fix it?"),
    ("A nightly job reads 300 GB on a machine with 16 GB of memory and must find duplicate records. How?",
     "A nightly job that took 20 minutes now takes five hours after one table grew. How do you find out why?"),
    ("Checkout traffic jumps twentyfold in the first minute of a sale. A region fails mid-sale. How do you keep carts?",
     "Checkout shows an item in stock that sold out four seconds ago. How do you decide what the buyer sees?"),
]


def main():
    encode = QuestionVectorStore().embedder.encode

    def alike(pairs):
        return np.array([question_check.closest({"question": a}, [{"question": b}], encode)[0] for a, b in pairs])
    same, different = alike(SAME), alike(DIFFERENT)
    print("same question, other words:", np.sort(same).round(3))
    print("other question, same subject:", np.sort(different).round(3))
    line = question_check.SAME_QUESTION
    print(f"at {line}: {int((same >= line).sum())}/{len(same)} repeats caught, {int((different >= line).sum())}/{len(different)} good questions refused")


if __name__ == "__main__":
    main()
