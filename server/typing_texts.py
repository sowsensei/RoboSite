"""Each story has a separate ending for each keyboard difficulty."""

STORIES = {
    "ru": [
        (
            "Утром во дворе выпал первый снег. Маша заметила у крыльца цепочку мелких следов. Они вели к старой сосне и там обрывались. Вдруг с ветки прямо в капюшон упала шишка.",
            "На стволе сидела белка и внимательно смотрела на гостью.",
            "На высоте 3 метров сидели 2 белки, а под деревом лежали ещё 5 шишек.",
            'Маша записала в блокнот: "Белки у сосны, 8:15. Нашла 5 шишек!"',
        ),
        (
            "В школьной мастерской мы собрали маленький подъёмный кран. Стрела легко поднимала пустую корзину. Но стоило положить в неё камень, как вся модель начинала качаться.",
            "Мы закрепили с другой стороны груз, и кран встал ровно.",
            "С другой стороны мы поставили груз из 4 гаек по 5 граммов. Общая масса = 20 г.",
            'В журнале появилась запись: "Опыт №3. Груз 15 + 5 = 20 г. Кран устойчив!"',
        ),
        (
            "Оля рисовала подводный мир для игры. На синем фоне появились водоросли, ракушки и затонувший корабль. Стоило нажать на сундук, как из него выплывала смешная рыбка.",
            "Рыбка пускала пузыри и пряталась за бортом корабля.",
            "За 1 клик игрок получал 5 жемчужин. После 6 кликов счёт был равен 30.",
            'Над сундуком мигала подсказка: "Нажми 2 раза и получи +10 очков!"',
        ),
        (
            "Вечером за городом мы поставили на поляне телескоп. Сначала в окуляре было видно только светлое пятно. Папа медленно повернул колёсико, и край Луны стал чётким.",
            "На границе света и тени мы разглядели глубокие кратеры.",
            "Мы начали наблюдения в 21 час. За 15 минут мы зарисовали 3 кратера.",
            'В журнале я написал: "Снимок №4 готов! Время 21:15, заряд 75%."',
        ),
        (
            "В библиотеку привезли коробку новых книг. Лена разбирала рассказы о путешествиях и нашла между страницами сложенный лист. На нём был нарисован план школьного двора.",
            "Красная стрелка указывала на скамейку около фонтана.",
            "От двери нужно было пройти 12 шагов к клумбе, затем ещё 7 до скамейки.",
            'У фонтана была пометка: "Тайник №2! Код замка = 12 + 35."',
        ),
        (
            "После дождя на дорожке образовалась длинная лужа. Друзья сложили из бумаги лодки и устроили гонку. Ветер прижал белую лодку к берегу, а зелёная поплыла к финишу.",
            "Вдруг ветер сменил направление, и лодки поменялись местами.",
            "Лодка с номером 5 прошла 3 метра за 20 секунд и заняла 1-е место.",
            'На табло появилась строка: "Лодка №5 на финише! Время 00:20."',
        ),
        (
            "Когда в классе погас свет, на стене появился силуэт зайца. За ширмой ребята двигали фигурки на палочках. Чем ближе заяц подходил к лампе, тем больше была его тень.",
            "В конце спектакля огромный заяц легко перепрыгнул через дом.",
            "Мы отодвинули лампу на 30 сантиметров, и тень стала в 2 раза меньше.",
            'Режиссёр дал знак: "Сцена №2! Свет на 50%, звук на 30%."',
        ),
        (
            "На станции робот получил посылку и отправился по чёрной линии. На повороте он вдруг остановился. Саша заметил, что кусочек белой бумаги закрыл часть дорожки.",
            "Он убрал бумагу, и робот сам довёз посылку до нужного дома.",
            "Через 8 секунд робот снова поехал и доставил 2 коробки к дому 17.",
            'На экране загорелось сообщение: "Заказ №17 доставлен! Заряд 64%."',
        ),
    ],
    "en": [
        (
            "The wind blew a red kite into the branches of an apple tree. Ben tried to reach the string with a stick. Just then a little bird landed on the tail of the kite.",
            "The branch bent down and Ben caught the string at last.",
            "At 4 in the afternoon, Ben and his 2 friends flew the kite for 30 minutes.",
            'Ben sent a message: "Our kite is free! Meet us at 4:30 by gate #2."',
        ),
        (
            "A small robot rolled across the kitchen floor. It stopped beside a chair and turned in a circle. A blue sock was covering the little camera on the front of the robot.",
            "Mia took the sock off and the robot found its way home.",
            "In 15 minutes the robot cleaned 2 rooms and returned to station A-3.",
            'The screen showed a message: "Job #2 complete! Battery at 85%."',
        ),
        (
            "On Saturday our class visited a farm near the river. We picked apples and sorted them into baskets. The farmer showed us how to press the fruit to make fresh juice.",
            "We filled a jug and shared the juice under a shady tree.",
            "We picked 24 green apples and 12 red ones. We had 36 apples in all.",
            'We made a sign for the stand: "Fresh juice! Buy 2 cups for $3."',
        ),
        (
            "Sam drew a tiny dragon for his game. He gave it green wings and a long tail. When he pressed the space bar, the dragon flew up and landed on the roof of a castle.",
            "A golden key was hidden behind the tallest tower on the roof.",
            "The dragon found 3 keys and opened the door to room 12 on level 4.",
            'A sign above the tower said: "Level #4 unlocked! Bonus = 25%."',
        ),
        (
            "We built a bridge out of paper and put it between two desks. It fell as soon as we placed a toy car on it. Then we folded the paper into a row of little triangles.",
            "This time the car crossed the bridge without falling off.",
            "The new bridge was 30 cm long and held 4 cars with 2 blocks on top.",
            'Our team wrote down the result: "Test #3 passed! Load = 4 cars."',
        ),
        (
            "The sky was clear after dinner. We carried a blanket outside and lay down to look at the stars. A bright dot moved slowly across the sky without making a sound.",
            "My sister checked her map and told me it was a space station.",
            "We first saw it at 9 in the evening and followed it for 6 minutes.",
            'I wrote in my notebook: "Flight #7 at 9:15. What a clear night!"',
        ),
        (
            "A narrow path led from the school garden down to a pond. We sat very still and watched the water. A green frog climbed onto a flat stone and opened its mouth.",
            "Soon the other frogs joined in and the whole pond was singing.",
            "We counted 8 frogs on the bank and 5 in the pond. Total = 13 frogs.",
            'The class log said: "Pond #1 at 10:30. We spotted 13 frogs!"',
        ),
        (
            "Nora wanted to record the sound of rain for a school play. The sun was shining, so she put some rice in a long tube. She closed both ends and slowly turned it over.",
            "The rice made a soft sound like rain falling on a wooden roof.",
            "She used 2 cups of rice and made a recording that lasted 25 seconds.",
            'She saved the sound as rain_02.wav and set the volume to 60%.',
        ),
    ],
}
