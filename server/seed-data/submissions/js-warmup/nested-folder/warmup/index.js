function add(a, b) {
  return a + b;
}

function reverseString(text) {
  return text.split('').reverse().join('');
}

function isPalindrome(text) {
  const clean = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean === reverseString(clean);
}

function fizzBuzz(n) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    if (i % 15 === 0) out.push('FizzBuzz');
    else if (i % 3 === 0) out.push('Fizz');
    else if (i % 5 === 0) out.push('Buzz');
    else out.push(String(i));
  }
  return out;
}

function countVowels(text) {
  return (text.match(/[aeiou]/gi) || []).length;
}

module.exports = { add, reverseString, isPalindrome, fizzBuzz, countVowels };
